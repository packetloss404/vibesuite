# Archive & resume guide

**Status:** archive-ready, prepared 2026-12-10. The GitHub repository has not
been flipped to read-only yet. The running deployment is independent of the
archive and is not changed by it.

| Item | Value |
|---|---|
| Final code release | `r3` (2026-10-28) |
| Final test counts | 56 backend, 12 browser |
| Live URL | https://vibesuite.example.com |
| Host / container | `127.0.0.1:6425` / `vibesuite` |
| Running image | `vibesuite-release:r3` |
| Rollback image | `vibesuite:rollback-pre-r3` |
| Repository | `packetloss404/vibesuite` (private) |
| Archive state | prepared; final tag/release and GitHub archive pending |

The live instance was still healthy when this guide was written: zero restarts,
zero source errors, and four attention items (three overdue, one missing link).
The scanners had been running continuously since October; the contest table grew
from 573 to 721 rows. See [DEPLOYMENT.md](./DEPLOYMENT.md) for the release
evidence and [BACKUP.md](./BACKUP.md) for recovery.

## Why it is being archived

Vibesuite is a personal merged dashboard for hackathons, submissions, and local
git repos. It reached a stable, tested state and is no longer under active
development. Archiving keeps the code, docs, and deployment evidence together
for a future resume without implying maintenance.

## What will be frozen

- The `main` branch and all release tags.
- The source, tests, build, and documentation.
- The live container, until someone explicitly freezes or decommissions it.
- SQLite data lives on the VPS, **not** in Git.

## Run it from a fresh clone

Use Node 22 (the Docker image and `.nvmrc`); Node 20+ should work, but 22 is the
verified target.

```bash
git clone git@github.com:packetloss404/vibesuite.git
cd vibesuite
npm ci
npm run build
npm start          # http://127.0.0.1:9080
```

`npm run dev` builds and watches the frontend while the server runs. A fresh
database seeds demo contests and submissions unless `VH_NO_SEED=1`; repos only
appear after a scan. See [ENVIRONMENT.md](./ENVIRONMENT.md) and `.env.example`
for every variable. Auth is off unless all three `VIBESUITE_AUTH_*` values are
set.

## Tests

```bash
npm test             # 56 backend/unit/integration tests
npm run test:browser # builds assets, then 12 Puppeteer tests
```

The browser suite needs Chrome or Chromium. Set `PUPPETEER_EXECUTABLE_PATH` if
it is not auto-detected. There is no CI configuration; these are local gates.

## Data and backups

The database is a single SQLite file at `VH_DB_PATH` (default
`./vibesuite.db`). It is ignored by Git.

```bash
npm run db:backup -- --source vibesuite.db --dir backups
npm run db:restore -- --from backups/CHOSEN.db --to backups/restored.db
npm run db:verify  -- --source backups/restored.db
```

Restore only to a new path. The last recorded production backup is from the
2026-10-28 release drill; **take a fresh backup before freezing or
decommissioning**, and copy it off the VPS. Automatic scheduling and off-host
copying were never enabled.

## Deployment: keep, freeze, or decommission

The deployment root is `/srv/vibesuite` on the VPS. It is a copied directory,
not a Git checkout; pushing to a repository does not deploy it. The full
release/rollback procedure is in [DEPLOYMENT.md](./DEPLOYMENT.md).

**Keep it running as-is.** The current image keeps scanning Luma, Devpost, and
the headless sources. Third-party pages drift; nothing will fix them after the
archive.

**Freeze the scanners but keep the UI.** Add this to the deployment-local
override, then recreate the service:

```yaml
services:
  vibesuite:
    environment:
      VH_WORKERS: "off"
```

**Decommission the app.** Take a final backup, copy it off-host, then:

```bash
cd /srv/vibesuite
docker compose down
```

Remove the Caddy route separately. Keep `/srv/vibesuite/data` and the backups
until the off-host copy is verified. Do not delete the live database.

## Credentials

Production credentials live in `/srv/vibesuite/.env` (mode `600`) and are not
in this repository. If the repository is ever made public, rotate the auth
password and session secret, and review the internal IPs, SSH alias, and
`/opt` paths in the deployment docs before publishing.

No license is granted by this repository. Add one before making it public or
accepting contributions.

## Resume checklist

1. If the repository is archived, unarchive it (Settings → Unarchive, or
   `gh repo unarchive packetloss404/vibesuite`).
2. Clone, install with Node 22, run `npm test` and `npm run test:browser`.
3. Read [SECURITY.md](../SECURITY.md): the archived lockfile has known
   advisories; refresh `hono`, `@hono/node-server`, `puppeteer`, `ws`, and
   `zod` before exposing the app again.
4. Check scanner drift first: Lu.ma slugs, Devpost API/HTML, and the
   Cerebral Valley / lablab Puppeteer selectors are the fragile parts.
5. Start with `VH_WORKERS=off` against a restored database copy, then enable
   scanners deliberately.
6. Rotate auth credentials if the repo or deployment docs were shared.
7. Re-read [DEPLOYMENT.md](./DEPLOYMENT.md) and [BACKUP.md](./BACKUP.md)
   before touching production.

The deferred product work is in [backlog.md](../backlog.md); the suggested
order is in [ROADMAP.md](./ROADMAP.md).
