# VPS deployment runbook

> **Archive-ready 2026-12-10.** The repository is prepared to be read-only; no
> new deploys are expected. The live container still runs `vibesuite-release:r3` on
> `127.0.0.1:6425` (healthy, zero restarts at the archive scan). Archiving
> the repository does not stop it. See [ARCHIVE.md](./ARCHIVE.md) for freeze
> and decommission steps.

**Owner:** repository/deployment maintainer · **Frequency:** per approved release

**Last deployment:** 2026-10-28 · **Archived:** 2026-12-10

Use this procedure to publish a tested commit, verify the public application,
or roll back its image. A Git push alone does not deploy this service.

## Verified production layout

| Item | Value |
|---|---|
| Public application | https://vibesuite.example.com |
| Host / listener | `127.0.0.1:6425` (`vibesuite-host`) |
| TLS | Caddy proxies to the private listener |
| SSH on the operator workstation | `ssh vibesuite-host` (configured alias) |
| Deployment root / Compose project | `/srv/vibesuite` / `vibesuite` |
| Container | `vibesuite`, non-root, read-only root filesystem |
| Live revision | `r3` |
| Release source / image | `/srv/vibesuite/releases/r3` / `vibesuite-release:r3` |
| Configuration | Root `compose.yaml`, `compose.override.yaml`, and private `.env` |
| Database | Host `data/vibesuite.db` → container `/data/vibesuite.db` |
| Repository mount | Host `repos/` → container `/repos`, read-only |
| Backups | Host `data/backups/` → container `/data/backups/` |
| Previous image | `vibesuite:rollback-pre-r3` |

The deployment root is a copied directory, **not a Git checkout**. Archived
release source is kept separately from live state. The local override currently
contains:

```yaml
services:
  vibesuite:
    image: vibesuite-release:r3
    build:
      context: ./releases/r3
```

Compose runs from `/srv/vibesuite`, so the existing `.env`, data, and repo mounts
stay at that root. Do not overwrite them from an archive. Preserve any future
deployment-specific environment or mount settings when updating the override.

## Prerequisites

- An approved release commit on main, with required tests and build passing.
- SSH access to the host, Docker/Compose access, and sufficient disk space.
- Existing authentication settings in `.env` (mode `600`); do not print them
  or copy them into the repository. See [ENVIRONMENT.md](./ENVIRONMENT.md).
- A current backup and retained previous image before switching the service.

The examples below use **Bash**. On Windows, use Git Bash/WSL or equivalent
PowerShell commands. Run workstation and VPS sections on the named machine;
shell variables do not carry across SSH sessions. Choose a new release ID for
each deployment; do not reuse an existing release directory or image tag.

## Procedure

### 1. Validate and transfer the selected commit — workstation

From a clean repository checkout:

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
scp "/tmp/vibesuite-$release.tar" vibesuite-host:/tmp/
printf 'Revision: %s\nRelease: %s\n' "$revision" "$release"
```

Expected: tests/build pass and the archive contains only committed files. Stop
on a failed command; do not transfer uncommitted fixes as a production release.
Record the printed revision for the next step.

### 2. Build and retain rollback state — VPS

Connect with `ssh vibesuite-host`. Replace the revision placeholder with the
full value selected above, then run these steps in the same shell:

```bash
set -euo pipefail
cd /srv/vibesuite
revision=REPLACE_WITH_FULL_COMMIT_SHA
[[ $revision =~ ^[0-9a-f]{40}$ ]]
release=${revision:0:12}
df -h .
docker compose ps vibesuite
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

Expected: the new image builds while the existing service keeps running. If
the build fails, leave the running container and override unchanged.

### 3. Back up and restore a copy — VPS

The following uses the new image's standalone storage command without starting
scanners or modifying the live schema:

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

Expected: checksums, integrity, and all six table counts pass. For schema
changes, also open the restored copy with the new application, workers off,
and verify representative records before switching production. See
[BACKUP.md](./BACKUP.md). If recovery fails, stop the release process.

### 4. Select the release and recreate only Vibesuite — VPS

Update only the image and build context in `compose.override.yaml`. For the
current two-field override, the complete replacement is:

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
docker inspect vibesuite --format '{{.State.Health.Status}} {{.Config.Image}} {{index .Config.Labels "org.opencontainers.image.revision"}}'
```

Expected: `healthy`, the selected image, and the selected full revision.
Recreation briefly interrupts requests. A failed health gate requires log
inspection and application rollback; do not rebuild unrelated services.

## Verification

From `/srv/vibesuite`, check `docker compose ps vibesuite` and recent
`docker logs --since 5m vibesuite`. Through the public HTTPS address verify:

- `/healthz` and `/login` return 200; anonymous `/` redirects to login and
  `/api/attention` returns 401.
- Login succeeds; the session cookie has Secure, HttpOnly, and SameSite=Lax.
- Today, Contests, Submissions, Repos, and Admin render without JavaScript errors.
- Needs attention loads and actions open their records. JavaScript, CSS, and
  fonts load from `/assets/`; no browser Babel or CDN compilation is required.
- Authenticated requests for `/.env`, `/server/index.mjs`, `/src/main.jsx`, and
  `/package.json` return 404.
- Live integrity passes and saved submission fields and contest/repo/source
  IDs remain present. Scanner/retention changes can legitimately alter counts.

Record revision, image, backup paths, verification results, and any remaining
issues in the release directory's `DEPLOYMENT.md`. Update the repository's
README and changelog separately; documentation commits do not change the
running application image.

## Freeze or decommission after archive

The running deployment is independent of the repository archive. To stop
scanner writes without taking the UI down, add this to the deployment-local
override and recreate the service:

```yaml
services:
  vibesuite:
    environment:
      VH_WORKERS: "off"
```

To decommission, take a final backup, copy it off the VPS, run
`docker compose down` from `/srv/vibesuite`, and remove the Caddy route
separately. Keep `/srv/vibesuite/data` and the backup files until the off-host
copy is verified. Do not delete the live database.

## Rollback

For the **2026-10-28 source-repair release `r3`**, the retained
rollback file selects the previous image. Run on the VPS:

```bash
cd /srv/vibesuite
cp releases/r3/previous-override.yaml compose.override.yaml
docker compose up -d --no-build --wait --wait-timeout 90 vibesuite
```

That override selects `vibesuite-release:r2`; the image is also
tagged `vibesuite:rollback-pre-r3`. For subsequent releases following
this runbook, restore that release's saved `previous-override.yaml` instead,
then run the same Compose command. Retain the previous image and source until
the replacement is accepted.

Application rollback leaves the live database in place. The `r1` schema
changes are additive. For future incompatible migrations, assess schema
compatibility before running an older image. If data recovery is required,
stop the service, restore to a **new path**, and update `VH_DB_PATH` in the
override as described in [BACKUP.md](./BACKUP.md). Never overwrite an active
database or delete its WAL/SHM files.

## Troubleshooting and escalation

| Symptom | Next action |
|---|---|
| Container fails startup | Inspect logs, required auth values, `/data` permissions, and selected image. Roll back if health cannot be restored. |
| Container healthy but public site fails | Check Caddy reachability to `127.0.0.1:6425` and TLS routing; preserve the app's authentication configuration. |
| Frontend blank or old | Check the override's image/context and revision label, rebuild the selected release if assets are missing, then reload the browser. |
| Restore reports a lock, checksum, or integrity error | Preserve the source and manifest; use a new destination and investigate before deploying. |
| Attention reports a source 404 | Review the source URL/calendar slug in Admin. A failed provider is separate from application health. |

If authentication, data integrity, or public access cannot be restored, stop
further changes and contact the repository/deployment maintainer through the
existing support conversation. Include revision, health state, and redacted
error details; never include `.env`, credentials, or session cookies.

## Deployment history and open operations

### 2026-10-28 — source repair release `r3`

Deployed from commit `r3` while the
`r2` container kept running. The pre-release backup and restore drill
matched all six counts and reported `integrity: ok`; the previous image was
retained as `vibesuite:rollback-pre-r3`. The release passed 56 backend
and 12 browser tests. After switching, all six Luma sources were repaired in the
live database: the three dead per-city AI Tinkerers rows were deleted (Lu.ma
redirects them to the `aitinkerers` umbrella), Build Club moved to
`buildercommunityanz`, and `genai-sf` was relabelled Bond AI SF. A manual Luma
run then completed **six calendars and 120 events with zero failures**, and
every Luma source reported zero consecutive failures and no error. Attention
fell from nine items to four: three overdue and one missing link, with no scan
errors. Public health/login, authenticated five-screen Chromium (no page
errors, no remote assets), authenticated 404s for protected paths, and live
integrity all passed. `vibe_events` was busy on its scheduled headless scan at
verification with no last error.

### 2026-10-28 — release `r2`

Deployed at the user's request from commit
`r2`. The release passed 55 backend and
12 browser workflow tests locally, built while the old container kept running,
and retained `vibesuite:rollback-pre-r2`. The pre-release backup and
restore drill matched all six table counts; the restored copy reported
`integrity: ok`. After switching, the container was healthy with zero restarts.
Public `/healthz` and `/login` returned 200, anonymous `/` redirected to
`/login`, anonymous API requests returned 401, and authenticated Chromium
rendered Today, Contests, Submissions, Repos, and Admin with no page errors and
no remote assets. Authenticated `/.env`, `/server/index.mjs`, `/src/main.jsx`,
and `/package.json` returned 404; live integrity passed. Contest, submission,
repo, and source counts were unchanged; the 30-day retention policy pruned old
`agent_log` rows on boot, as designed. The attention queue loaded nine items:
three overdue, five scan errors (four Luma 404s), and one missing link.

### 2026-09-04 — release `r1`

On **2026-09-04**, Codex deployed `r1` at the user's request. The container
was healthy with zero restarts at verification. Public login and all five
screens passed a Chromium smoke test with external assets blocked and no page
errors. The production backup restored with matching counts, the new app opened
the restored copy, and live record preservation passed. See
[BACKUP.md](./BACKUP.md#production-recovery-drill--2026-09-04) for evidence.

The attention view reported 404 responses for **AI Tinkerers SF**, **AI Tinkerers
Seattle**, **AI Tinkerers Palo Alto**, and **Build Club**. Those source
configurations were repaired in the 2026-10-28 `r3` release.
Automatic backup scheduling and off-host copying were not enabled. Repository
mounts remain the existing `/repos` placeholder; host-port restrictions and
remaining authentication work are tracked in [backlog.md](../backlog.md).
