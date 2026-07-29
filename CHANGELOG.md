# Changelog

All notable changes to Vibesuite. Dates are local; entries are grouped newest-first.

## Unreleased

### Added
- **Profile menu + dark mode.** A circular avatar in the top bar opens a
  dropdown with **Settings** (opens the existing Tweaks panel), **Light /
  Dark** (real toggle — the whole palette swaps), and **Change password**
  (stub — toasts "coming soon" since there's no auth boundary yet). The
  Tweaks panel also gets a new `Theme` row so the toggle is reachable from
  there too. The `vh:tweaks` localStorage key now persists `theme` alongside
  `accent`, `density`, and `feed`. Dark mode is warm-tinted (not a pure-
  black invert) so the existing `--ok`/`--warn`/`--bad` semantic colors
  still read.
- **App selector in the sidebar.** A segmented `Vibehack | Both | Vibetrack`
  control sits at the top of the sidebar and filters which modules are shown.
  Modules are now grouped under `VIBEHACK` / `VIBETRACK` section labels, so
  the merge is visible at a glance. Switching modes auto-reroutes to the new
  app's landing page if the current route isn't part of the new mode, and the
  `G C/E/R/A` keyboard shortcuts respect the current mode too. The chosen
  app is persisted in `localStorage` (`vh:app`).
- **`docs/` folder.** Six focused docs: `ARCHITECTURE`, `ENVIRONMENT`, `API`,
  `REPOS`, `DATA`, `DEVELOPMENT`, plus a new `ROADMAP.md` listing the "5
  tonight / 5 by end of week / 1 to remove" backlog. The README is now a
  slim landing page that links out, so each piece of info lives in exactly
  one place.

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
- **Failed mutations now toast instead of silently failing.** `window.__vh_mut`
  used to reject on non-OK responses with a bare `HTTP 4xx`, and the form
  handlers in `modules.jsx` had no `try`/`catch` — so a 409 from
  `POST /api/entries` (or any 4xx/5xx) left the modal open with no feedback.
  `__vh_mut` now extracts the server's `{ error }` message, toasts it, and
  rethrows so the calling form still knows to keep the modal open.
- **Admin views now show live worker status.** The `Sidebar` polled
  `/api/workers/status` every 8s and stashed the result on
  `window.__vh_agents`, but `AgentAdminPanel` and `AdminLogPanel` read that
  global at render time without any way to re-render when it changed. Status
  was stale between mutations. Replaced with a `useAgents()` React Context
  in `src/app.jsx`; all three components now share one polled list and
  re-render on each tick.
- **Modal no longer flickers on parent re-render.** The `Modal` focus-trap
  effect had `onClose` in its dependency array, and every consumer passed
  a fresh inline arrow each render. Each parent re-render would tear down
  and re-set up the focus trap + body scroll lock, briefly unlocking scroll
  and stealing focus. `Modal` now keeps `onClose` in a ref and only
  depends on `open`.

### Added (TLC pass)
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
