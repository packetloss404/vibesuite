# Changelog

All notable changes to Vibesuite. Dates are local; entries are grouped newest-first.

## 1.0.0 — 2026-12-11 — final public archive

- Final public release under the MIT license.
- Internal deployment details were sanitized from the repository and its
  history. Earlier private release identifiers are relabelled `r1`–`r3` in
  this changelog and the deployment notes so they do not point at pre-archive
  commits.
- 56 backend and 12 browser tests pass; no application code changes in this
  release.
- Public archive; no further maintenance. See
  [docs/ARCHIVE.md](./docs/ARCHIVE.md).

## 2026-12-10 — archive preparation

Prepared the repository for a public archive: archive banner, ARCHIVE guide,
security notes, deferred roadmap, Node 22, and generic deployment/backup docs.
No application code changes.

## 2026-10-28 — production release `r3` (source repair)

Deployed to `127.0.0.1:6425` behind `https://vibesuite.example.com` from
`/srv/vibesuite/releases/r3`. Passed 56 backend and 12 browser tests,
a pre-release backup/restore drill with matching counts, public health/login
checks, and an authenticated Chromium pass over all five screens with no page
errors or remote assets. The four dead Luma rows were repaired and the scanner
then completed six calendars and 120 events with zero failures. Attention fell
from nine items to four (three overdue, one missing link, zero scan errors).
The previous image is retained as `vibesuite:rollback-pre-r3`.

### Fixed
- **Lu.ma scanner survives partner events without provider ids.** Some
  calendars list off-platform events (for example Partiful) where
  `event.api_id` is absent; the worker called `.replace` on it and failed the
  whole calendar. It now falls back to the calendar entry's stable `api_id`,
  preserves absolute event URLs instead of prefixing `lu.ma/`, skips events
  with no id at either level, and catches per-event errors so one malformed row
  cannot fail a source.
- **Dead Lu.ma sources replaced.** The per-city AI Tinkerers slugs are gone;
  Lu.ma redirects them to the working `aitinkerers` umbrella, so the duplicate
  rows were removed from the defaults. Build Club's calendar moved from
  `build-club` to `buildercommunityanz`. `genai-sf` is labelled Bond AI SF
  because that calendar was renamed.

### Testing
- Added a backend regression for Lu.ma partner events with no `event.api_id`,
  an entry-level fallback id, an absolute external URL, and an unidentifiable
  event (56 backend tests total).

## 2026-10-28 — production release `r2`

Deployed to `127.0.0.1:6425` behind `https://vibesuite.example.com` from
`/srv/vibesuite/releases/r2`. The release passed 55 backend tests and
12 browser workflow tests, a production backup/restore drill with matching
counts, public health/login checks, authenticated Chromium passes over all five
screens with no remote assets or page errors, authenticated 404s for protected
paths, and a live `PRAGMA integrity_check`. The previous image is retained as
`vibesuite:rollback-pre-r2`.

### Fixed
- **Contest teammates now persist.** The hack UPDATE never wrote the
  `teammates` column and manual creation hardcoded `0`, so the edit form's
  Teammates field always came back as 0. Both create and edit now save it.
- **The notification bell keeps read items.** `GET /api/notifications`
  defaulted to unread-only, contradicting both its own documentation and the
  bell's read/unread styling. The default is now read + unread;
  `?includeRead=0` remains the unread-only view.
- **Editing a submission no longer unlinks its contest.** The edit form always
  sends `hackId`, and an empty value was treated as an explicit unlink, wiping
  a link that the entry's contest code still resolved.
- **Deleted default sources stay deleted.** Default scanner rows were inserted
  on every boot, so a source removed in Admin reappeared after a restart. They
  are now seeded only when the database is created.
- **Retention no longer prunes a day early.** Agent-log and notification
  pruning compared SQLite's `YYYY-MM-DD HH:MM:SS` values with an ISO string
  containing `T`, which made every row on the cutoff date count as older.
  Both now use SQLite's `datetime('now', ?)`.
- **Modals keep their initial field focus.** The focus trap treated React's
  `autoFocus` prop as absent and moved focus to the header close button, where
  a space key could dismiss the dialog mid-typing.
- **Adding a source shows the new row.** Admin → Add source now switches to
  the Sources sub-tab instead of leaving the panel on Hosts.

### Added
- **Broader real-browser coverage.** The Puppeteer suite grew from 4 to 12
  tests. It now exercises app-switcher persistence and keyboard shortcuts,
  display settings, the notification lifecycle, contest create/edit/delete,
  submission create/task toggle/duplicate guard, CSV import plus the export
  request, repo scan/edit/checklist/remove/rescan, Admin source rules and
  hide-meetups, search, the New menu, and 390px layouts on every screen.

### Documentation
- Documented the verified VPS release layout, deploy/rollback procedure,
  production recovery evidence, and outstanding operational follow-ups.
- Corrected the seed description: the demo seed covers contests and
  submissions only; repos come from a scan.
- Corrected notification ordering (newest first), the `LUMA_CALENDARS`
  fallback behavior, and where `gitRemoteKey` lives.

## 2026-09-04 — production release `r1`

Deployed to `127.0.0.1:6425` behind `https://vibesuite.example.com` from
`/srv/vibesuite/releases/r1`. This consolidates the accumulated changes
below; some were already live before this release. The release passed 50
backend tests, 4 browser workflow tests, the production restore drill, public
login and all five screens. The prior image is retained for rollback. See
[docs/DEPLOYMENT.md](./docs/DEPLOYMENT.md).

### Added
- **Today attention queue.** Overdue and upcoming build/contest deadlines,
  blocked repositories, missing build links, and failed sources have filters
  and actions that open the relevant record. Refreshes after mutations and
  every 30 seconds, with explicit loading/failure states.
- **Verified backup and restore.** Storage commands use SQLite online backup,
  check integrity, foreign keys and row counts, record checksums, and restore
  only to a new path. Optional retention and a recovery runbook are included.
- **Workflow regression coverage.** Added HTTP, restart, provider-rescan,
  notification, attention, authentication, live-WAL recovery and browser tests.
  Browser tests block remote assets and cover all five screens and mobile width.
- **App-native authentication.** Optional username/password auth now renders a
  normal login page instead of relying on browser HTTP Basic Auth. Successful
  login issues an HMAC-signed, expiring HttpOnly/Secure/SameSite=Lax cookie;
  APIs return JSON 401 while browser navigation redirects to `/login`.
  Includes credential, tamper, expiry, and login-form tests.
- **Production container deployment.** Added a non-root, read-only Docker image
  and Compose service bound to `127.0.0.1:6425`, with persistent SQLite and
  read-only repo mounts, a 30-second shutdown grace period, and `/healthz`
  health checks. The service is deployed behind Caddy at
  `vibesuite.example.com`.
- **SSRF-safe URL import.** URL fetching now rejects credentials, private,
  loopback, link-local, and metadata addresses; pins validated DNS results;
  revalidates redirects; and bounds response size and time. Regression tests
  cover IPv4-mapped IPv6, mixed DNS answers, and redirect bypasses.
- **Linked-repo chip on Submissions.** Closes the cross-app loop in the
  other direction. A submission whose `repo_url` matches a tracked
  repo now shows a clickable chip on its row; clicking jumps to the
  Repos page with the row pre-expanded and scrolled into view (via a
  new `vh:focus-repo` sessionStorage key, mirroring the existing
  `vh:focus-entry` flow from the other side). Helper functions:
  `linkedRepoForEntry()` in `src/modules.jsx` and `openReposRoute()`,
  both the exact mirror of their entries-going-the-other-way
  counterparts. A submission with a `repo_url` that doesn't match any
  tracked repo shows a muted `untracked` label so you know the URL is
  set but the repo isn't being scanned.
- **Hack form: teammates + registration URL + notes.** Three schema
  fields (`teammates`, `registration_url`, `registration_notes`) that
  the `hacks` table already had and the seed already populated, but
  the Edit modal never exposed. The new fields are sent on save
  (PATCH `/api/hacks/:id`); `teammates` is a number input, the other
  two are URL and textarea respectively.
- **Notification delete button.** The bell now has a small `×` on the
  right of each row. Calls `DELETE /api/notifications/:id`, optimistically
  removes the row from local state, then refetches as a safety net.
  Useful for clearing a recurring worker-error notification once you've
  decided to live with it.

### Changed
- **Local frontend build.** Pinned esbuild bundles React, CSS, settings and
  packaged fonts into versioned assets under `dist/`. Components use ES imports
  and exports; browser-side Babel and CDN/font requests are removed. Docker now
  builds frontend assets in a separate stage. Run `npm run build` before start,
  or `npm run dev` to build and watch changes.
- **Seven review fixes.** CSV persistence now maps exported metadata correctly
  and preserves canonical deadlines. Restarts and unrelated edits preserve exact
  timestamps. Today/reminders include contest deadlines. Cross-app creation
  keeps pending intent until the destination mounts. Luma retains complete
  classification inputs and manual visibility. Devpost honors explicit open
  status without treating missing end dates as epoch. Failed/partial scans now
  produce failed HTTP responses, worker status, and visible error feedback.
- **Deadline reminders follow rescheduling.** Equal build/contest instants
  dedupe; changed instants can notify again. Creation, edit and import check
  reminders immediately. CSV/repo log summaries no longer create contest alerts.
- **Planning and developer documentation reconciled.** `backlog.md` is now the
  canonical open-work list with stable IDs and acceptance criteria;
  `docs/ROADMAP.md` owns sequence and release gates. README, API,
  architecture, environment, data, repo, and development docs now match the
  deployed auth, static allowlist, Docker topology, and workflow test coverage.
- **Source health uses `consecutive_failures`.** The bot-status pill in
  Admin → Sources now flips to bad when a source has any consecutive
  failures (not just when `last_error` is non-empty), and the
  per-row details line shows: `ran <timestamp> · took <s> · seen <n> ·
  +<n> new · <n> updated · <n> fails in a row · error: <text>`. Stale
  errors (older than the last successful run) are hidden so a
  long-fixed source doesn't keep its old error message visible.

### Removed
- **`POST /api/hacks/:id/register`** — superseded by `PATCH
  /api/hacks/:id/registration`, which is richer (lets you pick a
  status from the six-value enum, not just toggle). The associated
  `toggleHackRegistered` query in `db.mjs` was only called by the
  deleted route, so it went too.
- **`GET /api/sources/health`** — never called by the UI. The Admin
  panel reads health fields directly from `GET /api/sources`.
  `docs/API.md` and `docs/DEVELOPMENT.md` updated to point at
  `/api/sources` instead.
- **Browser-side source “ping.”** Cross-origin HEAD requests produced false
  failures whenever a healthy source disallowed CORS. Worker-maintained health
  fields are now the single source of truth.
- **Placeholder profile/password controls and demo-data fallbacks.** The top
  bar now exposes only real display settings, and failed API loads show honest
  empty states plus an error toast instead of fabricated sample data.

### Added (feature work)

- **Today landing page.** New `#today` route — a cross-app summary
  that opens by default when the app is in `Both` mode. One screen:
  stat strip (open contests, active submissions, tracked repos, total
  prize across registered hacks), then three panels — submissions due
  in the next 7 days, contests starting in the next 7 days, repos
  with commits in the last 24 hours. Submission rows deep-link to
  Entries with the row pre-expanded (same `vh:focus-entry` pattern
  the Contests module already uses). Sidebar adds a top-level "Today"
  item visible in every app mode; keyboard shortcut `g t` jumps to
  it. No new endpoints, no new schema — reads from the existing
  `window.HACKS` / `window.ENTRIES` / `window.REPOS` arrays.
- **In-app notifications system.** New `notifications` table;
  rules engine in `server/notifications.mjs` subscribes to the bus and
  fires four kinds: `event_new` (a worker added a new contest),
  `worker_error` (a worker logged at level `bad`), `event_soon`
  (a tracked contest starts within 24h), `submission_soon` (a
  submission's deadline is within 48h). The "soon" rules re-check
  every 30 min and dedupe by `(kind, source_id)`. The bell in the top
  bar got a full rewrite: unread count badge, auto-refresh every 20s,
  per-kind color, click-to-navigate via `link` (in-app hash routes
  jump straight there; external URLs open in a new tab), `mark all
  read` button. Routes: `GET /api/notifications`,
  `POST /api/notifications/:id/read`, `POST /api/notifications/read-all`,
  `DELETE /api/notifications/:id`.
- **CSV import / export for entries.** `server/csv.mjs` does an
  RFC 4180 round-trip; sub-list fields (team, tasks) are pipe-
  separated inside a single cell so the file stays spreadsheet-
  friendly. Tasks use `[x]` prefix for done. Routes:
  `GET /api/entries/export.csv` (downloads a file with the filename
  `vibesuite-entries-YYYY-MM-DD.csv`),
  `POST /api/entries/import` (accepts a CSV body, returns a summary).
  Submissions page gets `export CSV` and `import CSV` buttons in the
  actions bar.
- **`npm test` runs the full suite.** 37 tests across the original lib, DB,
  and CSV files plus colocated auth, SSRF, and database regression tests.
  Database tests use temporary SQLite files with `VH_NO_SEED=1`.
- **Agent-log retention.** New `pruneAgentLog(days)` query in
  `db.mjs`; called once on server boot with `VH_LOG_RETENTION_DAYS`
  (default `30`, set `0` to opt out). Drops rows with a
  non-null `created_at` older than the cutoff. Pre-migration rows
  with `created_at = NULL` are preserved.
- **Keyboard shortcut for the app switcher.** `g 1` / `g 2` / `g 3`
  toggle Vibehack / Both / Vibetrack. Lives in the existing `g`-prefix
  handler in `src/app.jsx`. Also added a `meta/ctrl/alt` guard so
  browser shortcuts (Cmd-1, Cmd-2 for tab switching) keep working.
- **One-click "hide all meetups"** in the Admin sources panel. Matches
  the luma worker's noise patterns (meetup, happy hour, tinkerers,
  build club, founders, summit, panel) against every contest's `host`
  field, and toggles `hidden=1` on each match. Useful after the
  initial seed to clean up the table in one go.
- **Display settings + dark mode.** The top-bar `Aa` control opens the Tweaks
  panel. The `vh:tweaks` localStorage key persists `theme` alongside `accent`,
  `density`, and `feed`. Dark mode is warm-tinted (not a pure-black invert) so
  the existing `--ok`/`--warn`/`--bad` semantic colors still read.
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
- **Static files are allowlisted.** Only the app shell, favicon, and safe
  `src/*.jsx` paths can reach `serveStatic`; server source, manifests,
  environment files, Git metadata, and SQLite sidecars return 404.
- **Graceful shutdown waits for real work.** HTTP, notification timers,
  workers, the shared browser, and SQLite now stop in order, and active worker
  promises are tracked so the container grace period can drain them.
- **Backend mutation edge cases.** Entry progress and JSON collections are
  normalized, stale contest links are cleared when URLs change, idempotent
  source creation returns the existing row, scheduled worker status is
  accurate, and overlapping manual runs are rejected.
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
- Demo seed data (7 contests, 4 submissions) on first run unless
  `VH_NO_SEED=1`. Repos are not seeded; they appear after a git scan.

## Origin

- **Vibehack** — the Hono + SQLite contest tracker. Repository scanner agents,
  registration tracking, calendar.
- **Vibetrack** — the local git repo tracker. Status / progress / checklist /
  notes per repo, scanned from `VIBETRACK_SCAN` directories.

Both lived as standalone projects; Vibesuite keeps Vibehack's stack as the
host and ports Vibetrack's `repos` model and git-scan into it.
