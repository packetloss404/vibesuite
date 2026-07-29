# HTTP API

All routes are served from the Hono app in `server/index.mjs`. JSON in, JSON
out, except where noted. The body cap is 5 MB (Hono `bodyLimit`); oversized
bodies get a `413 payload too large`.

## Health

- `GET /healthz` → `{ ok: true }`

## Contests (hacks)

- `GET /api/hacks` — all contests, including hidden ones.
- `POST /api/hacks` — create a manual contest. Body: `{ name, host?, starts?, ends?, prize?, … }`.
- `PATCH /api/hacks/:id` — partial update.
- `DELETE /api/hacks/:id` — remove.
- `POST /api/hacks/:id/register` — toggle the boolean `registered` flag.
- `PATCH /api/hacks/:id/registration` — set `registered`, `registration_status`, `registration_url`, `registration_notes`, `registered_at` in one shot.
- `PATCH /api/hacks/visibility` — bulk hide/show by `host`, `website`, `source`, or `source_key`. Body: `{ field, value, hidden }`.

## Submissions (entries)

- `GET /api/entries` — all submissions, including submitted (archived) ones.
- `POST /api/entries` — create. Returns `409 duplicate entry` if a non-`Submitted` entry already links the same contest (pass `allowDuplicate: true` to override).
- `PATCH /api/entries/:id` — partial update.
- `PATCH /api/entries/:id/tasks/:idx` — toggle one task's `d` (done) flag; recomputes `progress` from the task ratio.
- `DELETE /api/entries/:id` — remove.
- `GET /api/entries/export.csv[?includeSubmitted=0]` — downloads a CSV
  of every entry. Pipe-separated sub-list fields (team, tasks);
  `[x]` prefix marks a task as done. Filename includes today's date.
- `POST /api/entries/import` — accepts a CSV body, returns
  `{ created, updated, failed, warnings, ids }`. Existing entries
  (matched by `id` in the CSV) are updated; rows with no `id`
  create new entries. Force-create duplicates by sending
  `allowDuplicate: true` per row (the route does this internally).
- `POST /api/import-url` — body `{ url }`. Returns the matched contest + linked submission if any, or a freshly-fetched title/host. Also returns `duplicate: true` and the existing entry if a non-`Submitted` submission already exists for the resolved contest.

## Calendar

- `GET /api/calendar` — current month + the events (start/due) for that month.

## Agent log

- `GET /api/log?limit=N` — last `N` lines (1..1000, default 200), oldest first.
- `GET /api/log/stream` — SSE stream of `agent_log` rows. Initial replay of the last 20, then live events. Sends a `:ping` every 20s to keep the connection alive.

## Notifications

- `GET /api/notifications[?includeRead=0&limit=50]` — `{ items, unread }`.
  Returns the most recent `limit` notifications, oldest first within
  the page. By default includes both read and unread; pass
  `?includeRead=0` for just the unread.
- `POST /api/notifications/:id/read` — marks one notification as read.
  Idempotent — calling twice is a no-op.
- `POST /api/notifications/read-all` — marks every unread notification
  as read in one shot. Returns `{ changed }`.
- `DELETE /api/notifications/:id` — dismisses one notification.

The rules engine in `server/notifications.mjs` subscribes to the bus
and inserts notifications for these four kinds:

| `kind` | When it fires |
|---|---|
| `event_new` | A worker just added a new contest. |
| `worker_error` | A worker logged at level `bad`. |
| `event_soon` | A tracked contest starts within the next 24h. |
| `submission_soon` | A non-`Submitted` entry's deadline is within the next 48h. |

The soon-rules re-check every 30 minutes. Notifications are deduped
on `(kind, source_id)` so the same deadline won't fire twice. Old
notifications (older than 30 days) are pruned on a timer.

## Sources

- `GET /api/sources` — all scanner source rows.
- `GET /api/sources/health` — same rows with only the health fields (used by the Admin UI).
- `POST /api/sources` — add a source. Body: `{ kind: 'luma'|'headless'|'devpost', url, label?, note?, enabled? }`. Idempotent by URL.
- `PATCH /api/sources/:id` — partial update.
- `DELETE /api/sources/:id` — remove.

## Repos

- `GET /api/repos` — all tracked repos.
- `POST /api/repos/scan` — scan `VIBETRACK_SCAN` for new git repos, upsert by `local_path`, refresh git info. Returns `{ ok, scanned, added, updated, dirs }`.
- `PATCH /api/repos/:id` — partial update (status, progress, tags, todos, notes, name, url, lang, descr).
- `PATCH /api/repos/:id/todos/:idx` — toggle a checklist item, recompute `progress`.
- `DELETE /api/repos/:id` — stop tracking. A later scan re-adds if the path still exists.

## Workers

- `GET /api/workers/status` — public-agent status. Each agent reports `{ name, label, state, lastRun, lastError, runs, members }`.
- `POST /api/workers/:name/run` — manually trigger `luma`, `headless`, `devpost`, `vibe_events`, or `hackathons`. `:name` is the public agent name; `vibe_events` runs luma + headless, `hackathons` runs devpost.

## Static

Everything else is served from the project root by `serveStatic`. Paths that
match `(^|/)(.env* | .git | *.db | *.sqlite | *.sqlite3 | *.db-*)` are blocked
with `403 Forbidden` before they reach `serveStatic`. The block also catches
`vibesuite.db-wal`, `vibesuite.db-shm`, `vibesuite.db-journal`.
