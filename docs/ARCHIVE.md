# Archive & resume guide

**Status:** archived. This repository is a public, read-only reference under
the MIT license. The original private deployment is not part of this
repository; hostnames, IPs, credentials, and backup paths were removed.

| Item | Value |
|---|---|
| Final release | `v1.0.0` |
| Final test counts | 56 backend, 12 browser |
| Repository | public archive, MIT |
| Original deployment | private; details omitted |
| Data | not included in Git; SQLite only |

## Why it is archived

Vibesuite is a personal merged dashboard for hackathons, submissions, and local
git repos. It reached a stable, tested state and is no longer under active
development. The public archive keeps the code, tests, and design notes
together for future reference or a resume.

## What is frozen

- The `main` branch, the `v1.0.0` tag, and the release notes.
- The source, tests, build, and documentation.
- No live service, credentials, or database are included in this repository.

## Run it from a fresh clone

Use Node 22 (the Docker image and `.nvmrc`); Node 20+ should work, but 22 is the
verified target.

```bash
git clone https://github.com/packetloss404/vibesuite.git
cd vibesuite
npm ci
npm run build
npm start          # http://127.0.0.1:9080
```

`npm run dev` builds and watches the frontend while the server runs. A fresh
database seeds demo contests and submissions unless `VH_NO_SEED=1`; repos only
appear after a scan. See [ENVIRONMENT.md](./ENVIRONMENT.md) and `.env.example`
for every variable.

## Tests

```bash
npm test             # 56 backend/unit/integration tests
npm run test:browser # builds assets, then 12 Puppeteer tests
```

The browser suite needs Chrome or Chromium. Set `PUPPETEER_EXECUTABLE_PATH` if
it is not auto-detected. There is no CI configuration; these are the local
gates.

## Data and backups

This repository does not contain a database. To create and restore one:

```bash
npm run db:backup -- --source vibesuite.db --dir backups
npm run db:restore -- --from backups/CHOSEN.db --to backups/restored.db
npm run db:verify  -- --source backups/restored.db
```

Restore only to a new path. Keep both the `.db` snapshot and its `.json`
manifest. See [BACKUP.md](./BACKUP.md) for the full procedure.

## Deployment

The app is designed for a single host: Docker Compose, one SQLite volume, one
read-only repository mount, and a reverse proxy in front. The generic
release/rollback/decommission procedure is in [DEPLOYMENT.md](./DEPLOYMENT.md).
There are no real hostnames, IPs, or credentials in this repository.

## Credentials

No credentials are included. The original deployment kept its `.env` outside
Git. If you deploy this yourself, create your own auth values and session
secret; never commit them.

## Resume checklist

1. If the repository is read-only, fork it or unarchive it first.
2. Clone, install with Node 22, run `npm test` and `npm run test:browser`.
3. Read [SECURITY.md](../SECURITY.md): the archived lockfile has known
   advisories; refresh `hono`, `@hono/node-server`, `puppeteer`, `ws`, and
   `zod` before exposing the app again.
4. Check scanner drift first: Lu.ma slugs, the Devpost API/HTML, and the
   Cerebral Valley / lablab Puppeteer selectors are the fragile parts.
5. Start with `VH_WORKERS=off` against a fresh or restored database, then
   enable scanners deliberately.
6. Re-read [DEPLOYMENT.md](./DEPLOYMENT.md) and [BACKUP.md](./BACKUP.md)
   before exposing anything.

The deferred product work is in [backlog.md](../backlog.md); the suggested
order is in [ROADMAP.md](./ROADMAP.md).

## License

MIT. See [LICENSE](../LICENSE).
