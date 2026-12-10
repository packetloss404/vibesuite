# Vibesuite

> **Archive-ready 2026-12-10.** This is the final code release: `r3`
> (56 backend, 12 browser tests). The repository is prepared to be marked
> read-only on GitHub; the live deployment is independent. See
> [docs/ARCHIVE.md](./docs/ARCHIVE.md) to resume, freeze, or decommission it.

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

- **Today / Needs attention** — overdue and upcoming build/contest deadlines, blocked repos, failed scans, and missing submission links, with filters and direct actions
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

Use Node 22 (see `.nvmrc`); Node 20+ should work, but 22 is the verified target.

```bash
npm ci
npm run build   # compile local browser assets into dist/
npm start        # or: npm run dev   (watch mode)
```

Open http://127.0.0.1:9080 · health check at `/healthz`.

The first start seeds demo contests and submissions. Repos are never seeded:
they appear only after a scan, so the Repos screen starts empty on a fresh
install. For an empty start, `VH_NO_SEED=1 npm start`. Static serving is allowlisted to the app
shell (`index.html`, `favicon.svg`, and compiled `assets/**` under `dist/`); server source, manifests,
environment files, and database files are not web-accessible.

## Production

Live at [vibesuite.example.com](https://vibesuite.example.com), behind Caddy and
Docker on **127.0.0.1:6425**. The GitHub repository is archive-ready; this
deployment is separate and keeps running until it is frozen or decommissioned.
Release **`r3`** was deployed and
verified on **2026-10-28**, including the end-to-end audit fixes, repaired
Luma sources, expanded browser coverage, attention view, local frontend
assets, and backup/restore checks. The previous releases, `r2` and
`r1`, remain available for rollback.

The VPS uses `/srv/vibesuite` with archived releases under `releases/`; it is
**not a Git checkout**. Its local `compose.override.yaml` selects the release
image and build context. Pushing to main does not deploy the application.
Existing authentication settings, database, and repository mounts are retained
across releases. Login uses signed, secure session cookies.

Validation passed: 56 backend tests, 12 browser workflow tests, production
health and login checks, all five screens in authenticated Chromium with no
remote assets or page errors, authenticated 404s for protected paths, and a
production backup/restore drill with matching counts across all six tables.
The repaired Luma scanner completed six calendars and 120 events with zero
failures. The previous image is retained for rollback. Automatic backup
scheduling and off-host copying remain disabled.

Use [docs/DEPLOYMENT.md](./docs/DEPLOYMENT.md) for release and rollback steps,
[docs/BACKUP.md](./docs/BACKUP.md) for recovery, and
[docs/ENVIRONMENT.md](./docs/ENVIRONMENT.md) for configuration. At verification
the attention queue loaded four items: three overdue deadlines and one
missing-link item, with zero scan errors. The four Luma sources that previously
returned 404 were repaired: the dead per-city AI Tinkerers rows now rely on the
working `aitinkerers` umbrella, and Build Club moved to `buildercommunityanz`.

## Documentation

The detail lives in `docs/`. One topic per file, no duplication.

| Doc | What it covers |
|---|---|
| [docs/ARCHIVE.md](./docs/ARCHIVE.md) | Archive state, fresh-clone runbook, resume checklist, freeze/decommission steps. |
| [SECURITY.md](./SECURITY.md) | Archived security status and dependency advisories. |
| [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) | How the server, workers, db, and frontend fit together. |
| [docs/ENVIRONMENT.md](./docs/ENVIRONMENT.md) | Every env var, defaults, and what they do. |
| [docs/API.md](./docs/API.md) | Every HTTP route, request/response shape. |
| [docs/REPOS.md](./docs/REPOS.md) | The Repos module: scanner config, fields, linking to submissions. |
| [docs/DATA.md](./docs/DATA.md) | SQLite tables, columns, indexes, and the migration story. |
| [docs/DEVELOPMENT.md](./docs/DEVELOPMENT.md) | Local-dev loop, conventions, common gotchas, testing. |
| [docs/DEPLOYMENT.md](./docs/DEPLOYMENT.md) | Verified VPS layout, release procedure, checks, and application rollback. |
| [docs/BACKUP.md](./docs/BACKUP.md) | Consistent live backups, verification, retention, and safe restore. |
| [docs/ROADMAP.md](./docs/ROADMAP.md) | Deferred roadmap, resume order, and first-day-back checklist. |
| [backlog.md](./backlog.md) | Deferred product, security, and maintenance work, preserved for a future resume. |
| [CHANGELOG.md](./CHANGELOG.md) | Version history and the archive entry. |

## Status & resuming

This project is archive-ready; there is no active roadmap. What shipped is
deployed and documented. What is deliberately deferred is in
[backlog.md](./backlog.md), with a suggested order in
[docs/ROADMAP.md](./docs/ROADMAP.md). To run it again, start with
[docs/ARCHIVE.md](./docs/ARCHIVE.md).

Known limitations carried into the archive:

- CSV team/task cells are pipe-separated; a literal `|` still splits values
  (`VS-010`).
- Schema changes use idempotent `ensureColumn()` migrations, not versioned
  migrations (`VS-008`).
- Authentication has login/logout endpoints but no logout UI or rate limiting
  (`VS-002`); host port `6425` is not restricted to Caddy (`VS-003`).
- Production repo mounts are still the `/repos` placeholder (`VS-009`).
- Automatic backups and off-host copies are not enabled.
- There is no CI; `npm test` and `npm run test:browser` are the gates.
- Scanners depend on third-party APIs/HTML and can drift after the archive.

Today starts with **Needs attention**: overdue and upcoming build/contest
deadlines, blocked repositories, missing repository/demo links on builds, and
failed scans. Filters narrow the queue; each action opens the relevant record.
The queue refreshes every 30 seconds and after mutations. Submitted entries
are excluded.

## Origin

Combined from the standalone `vibehack` and `vibetrack` projects. Vibehack's
Hono/SQLite stack is the host; Vibetrack's git-scan and repo model were
ported into it as the `Repos` module and a `repos` table. The merge is
visible in the sidebar: each module still lives under either the
`VIBEHACK` or `VIBETRACK` section, depending on which original app it
came from.
