# Vibesuite

A single local dashboard that merges two tools Vibesuite used to ship as
separate projects:

- **Vibehack** — a hackathon/contest **submission tracker** (contests, submissions, discovery/scraping admin)
- **Vibetrack** — a local git **repo tracker** ("where was I?": status, progress, checklists, notes per repo)

They run as one Hono + SQLite server on one port, sharing a nav shell. A
contest submission and the local repo you're building it in are linked
automatically by their git remote, so you can jump between "what am I
submitting" and "where was I in the code".

> See [CHANGELOG.md](./CHANGELOG.md) for what's new and what was fixed in each pass.

## Modules

- **Contests** — tracked hackathons and vibe-coding contests, registration states, filters
- **Submissions** — your real working system for contest entries (stage, progress, tasks, links)
- **Repos** — local git repositories discovered by scanning; per-repo status, progress, checklist, notes, tags
- **Admin** — source rules, event-scanning agents, and the admin log
- **+ New** — quick create menu (contest, submission, import URL, **scan repos**, add source)

Use the sidebar's `Vibehack | Both | Vibetrack` segmented control to
filter the modules by which app they came from.

## Stack

- frontend: React with a pinned esbuild pipeline; JavaScript, CSS, and fonts are served locally
- backend: Hono on Node.js
- database: SQLite via `better-sqlite3` (a single `vibesuite.db`)
- discovery: Puppeteer + fetch workers (contest scanners)
- repo scan: `git` invoked over your project directories

## Run Locally

```bash
npm ci
npm run build   # compile local browser assets into dist/
npm start        # or: npm run dev   (watch mode)
```

Open http://127.0.0.1:9080 · health check at `/healthz`.

The first start seeds demo contests, submissions, and repos. For an empty
start, `VH_NO_SEED=1 npm start`. Static serving is allowlisted to the app
shell (`index.html`, `favicon.svg`, and compiled `assets/**` under `dist/`); server source, manifests,
environment files, and database files are not web-accessible.

The deployed instance runs in Docker on `127.0.0.1:6425` behind Caddy at
[vibesuite.example.com](https://vibesuite.example.com). Public deployments use
the built-in login page and signed, secure session cookies. See
[docs/ENVIRONMENT.md](./docs/ENVIRONMENT.md) for the required auth settings.

## Documentation

The detail lives in `docs/`. One topic per file, no duplication.

| Doc | What it covers |
|---|---|
| [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) | How the server, workers, db, and frontend fit together. |
| [docs/ENVIRONMENT.md](./docs/ENVIRONMENT.md) | Every env var, defaults, and what they do. |
| [docs/API.md](./docs/API.md) | Every HTTP route, request/response shape. |
| [docs/REPOS.md](./docs/REPOS.md) | The Repos module: scanner config, fields, linking to submissions. |
| [docs/DATA.md](./docs/DATA.md) | SQLite tables, columns, indexes, and the migration story. |
| [docs/DEVELOPMENT.md](./docs/DEVELOPMENT.md) | Local-dev loop, conventions, common gotchas, testing. |
| [docs/BACKUP.md](./docs/BACKUP.md) | Consistent live backups, verification, retention, and safe restore. |
| [docs/ROADMAP.md](./docs/ROADMAP.md) | Ordered implementation plan and delivery gates for open work. |
| [backlog.md](./backlog.md) | Canonical list of open product, security, and maintenance work. |
| [CHANGELOG.md](./CHANGELOG.md) | Version history. |

## What's next

The canonical list is [backlog.md](./backlog.md); the ordered delivery plan
is [docs/ROADMAP.md](./docs/ROADMAP.md). Local frontend builds and tested
backup/restore are implemented. Current priorities are the authentication
lifecycle and deployment hardening; GitHub issue import and an iCalendar feed
follow those foundations.

Today now starts with **Needs attention**: overdue and upcoming build/contest
deadlines, blocked repositories, missing repository/demo links on builds, and
failed scans. Filters narrow the queue; each action opens the relevant record.
The queue refreshes every 30 seconds and after mutations. Submitted entries
are excluded. Backend checks run with `npm test`; real browser workflows run
with `npm run test:browser`.

## Origin

Combined from the standalone `vibehack` and `vibetrack` projects. Vibehack's
Hono/SQLite stack is the host; Vibetrack's git-scan and repo model were
ported into it as the `Repos` module and a `repos` table. The merge is
visible in the sidebar: each module still lives under either the
`VIBEHACK` or `VIBETRACK` section, depending on which original app it
came from.
