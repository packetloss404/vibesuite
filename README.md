# Vibesuite

**Archived · MIT · v1.0.0**

A local dashboard that merges two tools into one workspace:

- **Vibehack** — a hackathon/contest submission tracker: contests, submissions,
  deadlines, and discovery/scraping admin.
- **Vibetrack** — a local git repo tracker: status, progress, checklists,
  notes, and tags per repository.

One Hono + SQLite server, one browser tab. A contest submission and the local
repo you're building it in are linked by their git remote, so you can jump
between "what am I submitting" and "where was I in the code".

![Today view with the Needs attention queue](docs/screenshot-attention.png)

## Status

This repository is **archived and read-only**. It is the final public release
(`v1.0.0`) and is not maintained. The original private deployment is not part
of this repository; hostnames, IPs, credentials, and backup paths were removed.

Start with [docs/ARCHIVE.md](./docs/ARCHIVE.md) to run the app locally or
resume the project.

## Features

- **Today / Needs attention** — overdue and upcoming build/contest deadlines,
  blocked repos, failed scans, and missing submission links, with filters and
  direct actions.
- **Contests** — tracked hackathons and vibe-coding contests, registration
  states, filters, and a calendar.
- **Submissions** — stage, progress, tasks, team, links, notes, CSV
  import/export, and duplicate protection.
- **Repos** — scan local directories for git repositories; track status,
  progress, checklist, notes, tags, and link them to submissions.
- **Admin** — source rules, scanner agents, source health, and the live agent
  log.
- **Notifications** — contest, deadline, and worker events with a read/unread
  bell.
- **App switcher and display settings** — Vibehack/Both/Vibetrack modes,
  light/dark theme, accent, density, and keyboard shortcuts.

## Stack

- **Frontend:** React 18, bundled locally with esbuild; no CDN or browser Babel.
- **Backend:** Hono on Node.js.
- **Database:** SQLite via `better-sqlite3` (one `vibesuite.db`, WAL).
- **Discovery:** Lu.ma, Devpost, and Puppeteer headless workers.
- **Repo scan:** `git` invoked over configured project directories.

## Quick start

Node 22 is the verified target (`.nvmrc`); Node 20+ should work.

```bash
npm ci
npm run build   # compile local browser assets into dist/
npm start        # http://127.0.0.1:9080
```

`npm run dev` builds and watches the frontend while the server runs. A fresh
database seeds demo contests and submissions unless `VH_NO_SEED=1`. Repos are
never seeded; they appear after a scan. See
[docs/ENVIRONMENT.md](./docs/ENVIRONMENT.md) and `.env.example` for every
variable. Authentication is off unless all three `VIBESUITE_AUTH_*` values are
set.

## Tests

```bash
npm test             # 56 backend/unit/integration tests
npm run test:browser # builds assets, then 12 Puppeteer tests
```

The browser suite needs Chrome or Chromium; set `PUPPETEER_EXECUTABLE_PATH` if
it is not auto-detected. There is no CI configuration; these are the local
gates.

## Documentation

| Doc | What it covers |
|---|---|
| [docs/ARCHIVE.md](./docs/ARCHIVE.md) | Archive state, fresh-clone runbook, resume checklist, freeze/decommission notes. |
| [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) | Server, workers, database, and frontend structure. |
| [docs/API.md](./docs/API.md) | HTTP routes and request/response shapes. |
| [docs/DATA.md](./docs/DATA.md) | SQLite tables, columns, indexes, and migration notes. |
| [docs/REPOS.md](./docs/REPOS.md) | Repo discovery, tracking fields, and submission linking. |
| [docs/DEVELOPMENT.md](./docs/DEVELOPMENT.md) | Local-dev loop, conventions, gotchas, and testing. |
| [docs/ENVIRONMENT.md](./docs/ENVIRONMENT.md) | Every environment variable and default. |
| [docs/DEPLOYMENT.md](./docs/DEPLOYMENT.md) | Generic Docker + reverse-proxy release, rollback, and decommission procedure. |
| [docs/BACKUP.md](./docs/BACKUP.md) | Consistent SQLite backups, verification, retention, and restore. |
| [docs/ROADMAP.md](./docs/ROADMAP.md) | Deferred roadmap, resume order, and first-day-back checklist. |
| [backlog.md](./backlog.md) | Deferred product, security, and maintenance work. |
| [SECURITY.md](./SECURITY.md) | Archived security status and dependency advisories. |
| [CHANGELOG.md](./CHANGELOG.md) | Version history and the final release. |

## Known limitations

- CSV team/task cells are pipe-separated; a literal `|` still splits values
  (`VS-010`).
- Schema changes use idempotent `ensureColumn()` migrations, not versioned
  migrations (`VS-008`).
- Authentication has login/logout endpoints but no logout UI or rate limiting
  (`VS-002`); a deployment should restrict the app port to its reverse proxy
  (`VS-003`).
- Repository mounts in the sample Compose file are a placeholder (`VS-009`).
- Automatic backups and off-host copies are not included.
- Scanners depend on third-party APIs/HTML and can drift; they are not
  maintained after this archive.
- There is no CI; `npm test` and `npm run test:browser` are the gates.

## Origin

Combined from the standalone `vibehack` and `vibetrack` projects. Vibehack's
Hono/SQLite stack is the host; Vibetrack's git-scan and repo model were ported
into it as the `Repos` module and a `repos` table. The merge is visible in the
sidebar: each module lives under either the `VIBEHACK` or `VIBETRACK` section.

## License

[MIT](./LICENSE) © 2026 packetloss404.
