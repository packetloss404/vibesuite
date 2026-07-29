# Vibesuite

Vibesuite is a single local dashboard that merges two tools:

- **Vibehack** — a hackathon/contest **submission tracker** (contests, submissions, discovery/scraping admin)
- **Vibetrack** — a local git **repo tracker** ("where was I?": status, progress, checklists, notes per repo)

They now run as one Hono + SQLite server on one port, sharing a nav shell. A contest
submission and the local repo you're building it in are linked automatically by their
git remote, so you can jump between "what am I submitting" and "where was I in the code".

> See [CHANGELOG.md](./CHANGELOG.md) for what's new and what was fixed in each pass.

## Modules

- `Contests` — tracked hackathons and vibe-coding contests, registration states, filters
- `Submissions` — your real working system for contest entries (stage, progress, tasks, links)
- `Repos` — local git repositories discovered by scanning; per-repo status, progress, checklist, notes, tags
- `Admin` — source rules, event-scanning agents, and the admin log
- `+ New` — quick create menu (contest, submission, import URL, **scan repos**, add source)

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

### First-run tips

- The first `npm start` seeds demo contests, submissions, and repos into `vibesuite.db`.
  Want an empty start? `VH_NO_SEED=1 npm start`.
- The default repo-scan root is the parent of the Vibesuite directory
  (so the folder *above* `vibesuite/`). Override with
  `VIBETRACK_SCAN=/path/to/projects npm start` (comma-separated for multiple).
- Static serving is locked down: the server refuses to serve `.env`, `.git`,
  or any `*.db` / `*.sqlite*` file. Useful safety net for a single-user app
  that already sits on a public-ish port.

## Environment Variables

| Variable | Default | Description |
|---|---|---|
| `PORT` | `9080` | Server port |
| `VH_DB_PATH` | `./vibesuite.db` | SQLite database file |
| `VH_WORKERS` | `on` | Set `off` to boot without contest-scanning workers |
| `VH_NO_SEED` | — | Set `1` to start with an empty database (no demo seed) |
| `VIBETRACK_SCAN` | parent of the vibesuite dir | Comma-separated directories to scan for local git repos |

## Repos Workflow

In `Repos` you can:

- **scan** your configured directories (`VIBETRACK_SCAN`) for local git repos — branch, last commit, and remote are read from git
- track each repo's `status` (active / paused / blocked / done / idea), a status note, and a progress %
- keep a per-repo checklist (checking items recomputes progress) and freeform notes
- tag repos and record a short description / language
- see which repos are **linked to a submission** — matched by git remote against each submission's repo URL — and jump straight to that submission

Scanning is idempotent: it adds new repos, refreshes git info on existing ones by local path, and never duplicates. Removing a repo from tracking only forgets your tracking layer; a later scan re-adds it if it's still on disk.

## API

Submissions / contests (unchanged from Vibehack):
`/healthz`, `/api/hacks`, `/api/entries`, `/api/import-url`, `/api/calendar`,
`/api/sources`, `/api/log`, `/api/log/stream`, `/api/workers/status`, `/api/workers/:name/run`

Repos:

| Method | Endpoint | Description |
|---|---|---|
| `GET`  | `/api/repos` | All tracked repos |
| `POST` | `/api/repos/scan` | Scan `VIBETRACK_SCAN` dirs for git repos (upsert) |
| `PATCH`| `/api/repos/:id` | Update status, progress, tags, notes, todos, etc. |
| `PATCH`| `/api/repos/:id/todos/:idx` | Toggle a checklist item (recomputes progress) |
| `DELETE`| `/api/repos/:id` | Stop tracking a repo |

## Data

Everything lives locally in one SQLite file (`vibesuite.db`, gitignored). It's a
single-user, no-auth tool. On first run it seeds demo contests/submissions; run with
`VH_NO_SEED=1` for an empty start, then use `Repos → scan now` to populate real repos.

## Origin

Combined from the standalone `vibehack` and `vibetrack` projects. Vibehack's Hono/SQLite
stack is the host; Vibetrack's git-scan and repo model were ported into it as the `Repos`
module and a `repos` table.

## Development

- Line endings are pinned to LF via `.editorconfig` and `.gitattributes`. If
  you're on Windows and `git status` is showing every file as "modified", make
  sure `core.autocrlf` is `false` (or `input`) for this repo, and that
  `core.fileMode` is `false` so you don't see spurious 100755 ↔ 100644 diffs
  from cross-platform checkouts. Both are recommended for this repo.
- The frontend is intentionally a no-build-step React-via-Babel setup. Edits
  in `src/*.jsx` are picked up on the next page reload; no `npm run build`
  in the loop. If you add a new component, remember to attach it to `window`
  at the bottom of its file (see `components.jsx` for the pattern) so other
  files can reference it.
- The server workers (`server/workers/*.mjs`) all export `run()` and
  optional `start()` / `stop()`. `server/lib.mjs` is the right place for
  helpers shared by more than one worker.
