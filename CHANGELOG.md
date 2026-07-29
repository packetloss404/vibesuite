# Changelog

All notable changes to Vibesuite. Dates are local; entries are grouped newest-first.

## Unreleased

### Fixed
- **Scanners no longer rot every January.** The Devpost, Cerebral Valley, and
  lablab workers used to filter past events with a hardcoded `mentionsYear(text, 2025)`.
  Once the calendar rolled past 2025 the filter silently kept re-adding stale
  events forever. They now use a `hasPastYear(value, currentYear)` helper, so
  the filter keeps working in 2026, 2027, and beyond without manual upkeep.
- **One-off worker runs no longer lie about their state.** `track()` set
  `state = 'running'` after a successful run, which was the same label a
  scheduled worker would have — but a one-off `/api/workers/:name/run` isn't
  running any interval. The state machine is now `busy` / `idle` / `error`,
  and one-off runs return to `idle` when they finish, matching what the API
  caller actually sees.

### Added
- `server/lib.mjs` — small shared helpers (`currentYear`, `hasPastYear`,
  `mentionsYear`) used by the event scanners.
- `.editorconfig` and `.gitattributes` so the repo stays LF across Windows,
  macOS, and Linux checkouts. Replaces the "LF will be replaced by CRLF"
  noise that appeared on every `git status` on Windows.
- `CHANGELOG.md` (this file).
- This is also the first commit with `core.fileMode = false` for this repo,
  so Windows users no longer see "old mode 100755 / new mode 100644" diffs
  on every file after pulling.

## 0.1.0 — 2026-04-20

### Added
- **Vibesuite is born.** Vibehack (Hono + SQLite + Puppeteer contest scanner)
  and Vibetrack (local git repo tracker) are merged into a single app on
  one port with a shared nav shell. A `contest` and the local `repo` you're
  building it in are linked by git remote.
- Modules: `Contests`, `Submissions`, `Repos`, `Admin`, `+ New` menu.
- Scanners: Lu.ma (calendar slugs), Devpost (API + HTML fallback), Cerebral
  Valley and lablab.ai (Puppeteer/headless).
- SQLite schema with `hacks`, `entries`, `sources`, `agent_log`, `repos`
  tables and an idempotent `ALTER TABLE` migration layer.
- SSE stream of agent log events at `/api/log/stream` and a live admin log
  panel.
- 5 MB request body cap, static-file guard against serving `.env` /
  `.git` / `*.db*`, hard-coded `127.0.0.1` bind.
- Demo seed data (7 contests, 4 submissions, 3 repos) on first run unless
  `VH_NO_SEED=1`.

## Origin

- **Vibehack** — the Hono + SQLite contest tracker. Repository scanner agents,
  registration tracking, calendar.
- **Vibetrack** — the local git repo tracker. Status / progress / checklist /
  notes per repo, scanned from `VIBETRACK_SCAN` directories.

Both lived as standalone projects; Vibesuite keeps Vibehack's stack as the
host and ports Vibetrack's `repos` model and git-scan into it.
