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

- frontend: React via in-browser Babel (no build step)
- backend: Hono on Node.js
- database: SQLite via `better-sqlite3` (a single `vibesuite.db`)
- discovery: Puppeteer + fetch workers (contest scanners)
- repo scan: `git` invoked over your project directories

## Run Locally

```bash
npm install
npm start        # or: npm run dev   (watch mode)
```

Open http://127.0.0.1:9080 · health check at `/healthz`.

The first start seeds demo contests, submissions, and repos. For an empty
start, `VH_NO_SEED=1 npm start`. Static serving is locked down: `.env`,
`.git`, and any `*.db` / `*.sqlite*` file are blocked with `403`.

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
| [docs/ROADMAP.md](./docs/ROADMAP.md) | "5 tonight, 5 this week, 1 to remove" — what's on the list. |
| [CHANGELOG.md](./CHANGELOG.md) | Version history. |

## What's next

A short version of [docs/ROADMAP.md](./docs/ROADMAP.md). The full version
has rationale and rough order.

**Tonight (small, low-risk):** agent-log retention / prune; toast on
failed mutations; keyboard shortcuts for the app switcher; "ping" button
on each source row; one-click hide for noisy hosts.

**By end of week:** `node --test` suite with fixture HTML/JSON for each
scanner; in-app notifications (deadline alerts, worker errors); import a
repo's open GitHub issues as todos; iCalendar feed at `/api/calendar.ics`;
CSV import / export for entries.

**To remove:** the `window.__vh_agents` global. Replaced with a tiny
`useAgents()` React Context in this pass; just finishing the cleanup.

## Origin

Combined from the standalone `vibehack` and `vibetrack` projects. Vibehack's
Hono/SQLite stack is the host; Vibetrack's git-scan and repo model were
ported into it as the `Repos` module and a `repos` table. The merge is
visible in the sidebar: each module still lives under either the
`VIBEHACK` or `VIBETRACK` section, depending on which original app it
came from.
