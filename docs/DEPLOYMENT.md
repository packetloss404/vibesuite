# Deployment runbook (generic)

**Status:** archived. The original private deployment details were removed
from this public repository. This document keeps the generic single-host
procedure that was used; replace the placeholders with your own values.

Placeholders used below:

- `<deploy-host>` — SSH host or alias for the Docker host.
- `/srv/vibesuite` — deployment root.
- `https://your-domain.example` — public HTTPS address.
- `127.0.0.1:6425` — loopback listener behind the reverse proxy.
- `<release>` — a short release identifier, e.g. the first 12 characters of a
  commit SHA.

## Shape

| Item | Value |
|---|---|
| Public application | `https://your-domain.example` |
| Listener | `127.0.0.1:6425` (loopback only) |
| TLS | reverse proxy (Caddy/nginx) in front |
| SSH | `ssh <deploy-host>` |
| Deployment root | `/srv/vibesuite` |
| Container | `vibesuite`, non-root, read-only root filesystem |
| Database | `/srv/vibesuite/data/vibesuite.db` → `/data/vibesuite.db` |
| Repository mount | `/srv/vibesuite/repos` → `/repos` (read-only) |
| Backups | `/srv/vibesuite/data/backups` → `/data/backups` |

The deployment root is a copied directory, not a Git checkout. Compose uses a
deployment-local `.env` for auth and a deployment-local override for the image
and release context. Do not commit that `.env`.

## Prerequisites

- A tested commit, clean working tree, and passing `npm test` and
  `npm run test:browser`.
- SSH and Docker/Compose access to `<deploy-host>`.
- Auth values in `/srv/vibesuite/.env` (mode `600`): username, password, and a
  32+ character session secret.
- A current backup and a retained previous image before switching.

## Release procedure

### 1. Validate and transfer — workstation

```bash
set -euo pipefail
git fetch origin
test -z "$(git status --porcelain)"
revision=$(git rev-parse origin/main)
test "$(git rev-parse HEAD)" = "$revision"
release=${revision:0:12}
npm ci
npm test
npm run test:browser
git archive --format=tar --output="/tmp/vibesuite-$release.tar" "$revision"
scp "/tmp/vibesuite-$release.tar" <deploy-host>:/tmp/
```

Stop on a failed command. Do not deploy uncommitted fixes.

### 2. Build and retain rollback — deployment host

```bash
set -euo pipefail
cd /srv/vibesuite
revision=REPLACE_WITH_FULL_COMMIT_SHA
release=${revision:0:12}
test ! -e "releases/$release"
mkdir -p "releases/$release"
tar -xf "/tmp/vibesuite-$release.tar" -C "releases/$release"
printf '%s\n' "$revision" > "releases/$release/REVISION"
cp compose.override.yaml "releases/$release/previous-override.yaml"
docker inspect vibesuite --format '{{.Image}}' > "releases/$release/previous-image.txt"
docker tag "$(cat "releases/$release/previous-image.txt")" "vibesuite:rollback-pre-$release"
docker build --label "org.opencontainers.image.revision=$revision" \
  -t "vibesuite-release:$release" "releases/$release"
```

The existing service keeps running if the build fails.

### 3. Backup and restore a copy

```bash
docker run --rm --network none --read-only --tmpfs /tmp \
  --mount type=bind,source=/srv/vibesuite/data,target=/data \
  "vibesuite-release:$release" node scripts/storage.mjs backup \
  --source /data/vibesuite.db --dir /data/backups \
  > "releases/$release/backup-before-deploy.json"
backup=$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["path"])' \
  "releases/$release/backup-before-deploy.json")
docker run --rm --network none --read-only --tmpfs /tmp \
  --mount type=bind,source=/srv/vibesuite/data,target=/data \
  "vibesuite-release:$release" node scripts/storage.mjs restore \
  --from "$backup" --to "/data/backups/restore-drill-$release.db" \
  > "releases/$release/restore-drill.json"
python3 -c 'import json,sys; a,b=[json.load(open(p)) for p in sys.argv[1:]]; assert a["tables"]==b["tables"]; print("Restore counts match")' \
  "releases/$release/backup-before-deploy.json" "releases/$release/restore-drill.json"
```

For schema changes, also open the restored copy with the new app, workers off,
and verify representative records. If recovery fails, stop the release.

### 4. Switch the service

```bash
cat > compose.override.yaml <<YAML
services:
  vibesuite:
    image: vibesuite-release:$release
    build:
      context: ./releases/$release
YAML
docker compose config --quiet
docker compose up -d --no-build --wait --wait-timeout 90 vibesuite
docker inspect vibesuite --format \
  '{{.State.Health.Status}} {{.Config.Image}} {{index .Config.Labels "org.opencontainers.image.revision"}}'
```

Expected: `healthy`, the selected image, and the selected revision.

## Verification

- `/healthz` and `/login` return 200; anonymous `/` redirects to `/login`;
  anonymous `/api/*` returns 401.
- Login works and the cookie is `HttpOnly`, `Secure`, `SameSite=Lax`.
- Today, Contests, Submissions, Repos, and Admin render without JavaScript
  errors.
- Authenticated `/.env`, `/server/index.mjs`, `/src/main.jsx`, and
  `/package.json` return 404.
- Live integrity passes and representative records are intact.

## Rollback

Restore the release's saved `previous-override.yaml` and recreate:

```bash
cd /srv/vibesuite
cp releases/<release>/previous-override.yaml compose.override.yaml
docker compose up -d --no-build --wait --wait-timeout 90 vibesuite
```

Application rollback leaves the database in place. For an incompatible
migration, restore to a new path and point `VH_DB_PATH` at it. Never overwrite
an active database or delete its WAL/SHM files.

## Freeze or decommission

To stop scanners while keeping the UI, add this to the deployment-local
override and recreate:

```yaml
services:
  vibesuite:
    environment:
      VH_WORKERS: "off"
```

To decommission, take a final backup, copy it off-host, run
`docker compose down`, and remove the reverse-proxy route separately. Keep
`/srv/vibesuite/data` and the backups until the off-host copy is verified.
