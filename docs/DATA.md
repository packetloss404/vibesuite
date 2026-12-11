# Data model

> **Final as of 2026-12-11.** This is the final schema. Versioned migrations
> (`VS-008`) were never implemented; `ensureColumn()` remains the migration
> story. See [ARCHIVE.md](./ARCHIVE.md).

Everything lives in a single SQLite file at `VH_DB_PATH` (default
`./vibesuite.db`, gitignored). On first run the schema is created and demo
contests and submissions are seeded unless `VH_NO_SEED=1`. No repos are
seeded; the `repos` table fills from a git scan. The default source rows are
also seeded only on first run, so a deleted default stays deleted after a
restart.

## Tables

### `hacks`

Tracked contests / hackathons. Created on first start, extended over time
by the scanners.

| Column | Type | Notes |
|---|---|---|
| `id` | TEXT PK | App-generated, e.g. `h_<slug>_<ts>`. |
| `code` | TEXT UNIQUE | Short display code, e.g. `LFH-044`. |
| `name` | TEXT NOT NULL | Display name. |
| `host` | TEXT | Hosting organization / sponsor. |
| `website` | TEXT | Bare host, e.g. `devpost.com`. |
| `location` | TEXT | City, "Online", etc. |
| `attendance_mode` | TEXT | `online` / `hybrid` / `in_person` / `unknown`. |
| `starts`, `ends`, `due` | TEXT | Freeform human-readable dates (e.g. "May 04 23:59 UTC"). |
| `starts_at`, `ends_at`, `due_at` | TEXT | Canonical ISO 8601 timestamps. Startup backfills only missing values; unchanged date labels preserve existing precision on edits. |
| `prize` | TEXT | Freeform, e.g. "$25,000". |
| `tracks` | TEXT | JSON array, e.g. `["Agents","RAG"]`. |
| `status` | TEXT | `open` / `upcoming` / `closed`. |
| `registered` | INTEGER (0/1) | Convenience boolean. |
| `registration_status` | TEXT | `candidate` / `interested` / `registered` / `waitlisted` / `submitted` / `not_applying`. |
| `registration_url`, `registration_notes`, `registered_at` | TEXT | Self-explanatory. |
| `teammates` | INTEGER | Display number, not enforced. |
| `progress` | INTEGER 0..100 | Display percentage. |
| `you` | TEXT | Freeform, e.g. "In progress", "Placed 7th". |
| `source` | TEXT | `luma` / `devpost` / `cerebralvalley` / `lablab` / `headless` / `seed` / `custom`. |
| `source_url`, `source_key` | TEXT | The canonical URL and an internal grouping key. |
| `source_url_key` | TEXT | `canonicalUrlKey(source_url)`; the de-dup key. |
| `hidden` | INTEGER (0/1) | Set by the Admin "hide events" toggle. |
| `visibility_override` | INTEGER nullable | Manual hide/show choice. Luma classification cannot replace an explicit 0 or 1. |
| `classification_text` | TEXT | Complete Luma title/description/type inputs used for repeatable classification. |
| `created_at` | TEXT | Default `datetime('now')`. |

Indexes: `idx_hacks_source_url_key` (the de-dup key).

### `entries`

Your submissions, one per contest (or one per project if you allow
duplicates). Created manually, by import, or by pushing a `Contests` row
through the "add to submissions" button.

| Column | Type | Notes |
|---|---|---|
| `id` | TEXT PK | App-generated, `e_<ts>_<rand>`. |
| `hack` | TEXT | Freeform contest code, e.g. `LFH-044`. |
| `hack_id` | TEXT | FK-shaped link to `hacks.id`. |
| `project` | TEXT | Slug for the project, e.g. `gradient-scout`. |
| `title`, `tagline` | TEXT | Display fields. |
| `team` | TEXT | JSON array of handles. |
| `progress` | INTEGER 0..100 | Auto-recomputed on task toggle, manually editable. |
| `stage` | TEXT | `Idea` / `Scoping` / `Building` / `Polish` / `Submitted`. Submitted is the archive marker. |
| `deadline`, `deadline_at` | TEXT | Build-internal deadline, raw + ISO. |
| `risk` | TEXT | `low` / `med` / `high` / `done`. |
| `tasks` | TEXT | JSON array of `{ t, d }`. |
| `contest_name`, `contest_host`, `contest_url`, `contest_url_key` | TEXT | Snapshot of the linked contest at the time the entry was created/updated. |
| `contest_deadline`, `contest_deadline_at` | TEXT | Same, for the contest's own due date. |
| `contest_prize` | TEXT | Same. |
| `repo_url`, `demo_url` | TEXT | Where the project lives and runs. |
| `notes` | TEXT | Long-form. |

Indexes: `idx_entries_hack_id`, `idx_entries_contest_url_key`.

### `sources`

What the workers are allowed to scan. Seeded with a small default set when
the database is created; the user can add/remove/edit them from the Admin
panel, and removals persist across restarts.

| Column | Type | Notes |
|---|---|---|
| `id` | INTEGER PK AUTOINCREMENT | |
| `kind` | TEXT | `luma` / `devpost` / `headless`. |
| `url` | TEXT UNIQUE | Calendar slug for luma, full URL otherwise. |
| `url_key` | TEXT | `canonicalUrlKey(url)`. |
| `label` | TEXT | Human-friendly name. |
| `note` | TEXT | Freeform. |
| `enabled` | INTEGER (0/1) | Disabled rows are skipped by the worker. |
| `added_at` | TEXT | Default `datetime('now')`. |
| `last_checked_at`, `last_run_at`, `last_success_at`, `last_error_at` | TEXT | ISO timestamps. |
| `last_error` | TEXT | Truncated to 500 chars. |
| `consecutive_failures` | INTEGER | Increments on each error, resets on success. |
| `last_seen_count`, `last_added_count`, `last_updated_count` | INTEGER | Self-explanatory. |
| `last_duration_ms` | INTEGER | Wall time of the last run. |

Indexes: `idx_sources_url_key`.

### `agent_log`

Append-only log of worker activity, broadcast over SSE. Pruned on
boot by `pruneAgentLog(VH_LOG_RETENTION_DAYS)` (default 30 days).
Pre-migration rows with `created_at = NULL` are always preserved.

| Column | Type |
|---|---|
| `id` | INTEGER PK AUTOINCREMENT |
| `ts` | TEXT (HH:MM:SS) |
| `lv` | TEXT (`info` / `ok` / `warn` / `bad`) |
| `text` | TEXT |
| `created_at` | TEXT (default `datetime('now')`) |

Index: `idx_agent_log_created_at` (DESC).

### `notifications`

User-facing messages produced by the rules engine in
`server/notifications.mjs`. Each row maps to a UI item in the bell.
Dedupe is at insert time on `(kind, source_id)`, so the same deadline
won't re-fire on every server boot. Deadline keys include the canonical instant,
so rescheduling can create a new reminder. Checks and pruning run at startup,
every 30 minutes, and after submission creation, editing, or import.

| Column | Type | Notes |
|---|---|---|
| `id` | INTEGER PK AUTOINCREMENT | |
| `kind` | TEXT NOT NULL | `event_new` / `event_soon` / `submission_soon` / `worker_error`. |
| `title` | TEXT NOT NULL | One-line summary shown in the bell. |
| `body` | TEXT | Optional longer text. |
| `link` | TEXT | In-app hash route (`#contests`, `#entries`, `#admin`) or external URL. |
| `source_id` | TEXT | Dedup key: contest/entry ID plus deadline instant for reminders, or log ID for event/error notices. |
| `created_at` | TEXT (default `datetime('now')`) | |
| `read_at` | TEXT (default `''`) | ISO timestamp when the user marked it read; empty = unread. |

Indexes: `idx_notifications_created_at` (DESC),
`idx_notifications_kind_source` (for dedupe lookups).

### `repos`

Tracked local git repos. See [REPOS.md](./REPOS.md) for the user-facing
flow; this is the schema.

| Column | Type | Notes |
|---|---|---|
| `id` | TEXT PK | App-generated, `r_<8 hex>`. |
| `name` | TEXT NOT NULL | |
| `url` | TEXT | Browser-friendly (e.g. GitHub URL). |
| `local_path` | TEXT UNIQUE | Scanner identity key. |
| `status` | TEXT | `active` / `paused` / `blocked` / `done` / `idea`. |
| `status_text` | TEXT | Short freeform note. |
| `progress` | INTEGER 0..100 | Recomputed on todo toggle. |
| `tags` | TEXT | JSON array. |
| `todos` | TEXT | JSON array of `{ t, d }`. |
| `notes` | TEXT | |
| `descr` | TEXT | One-line description. |
| `lang` | TEXT | Free text. |
| `git_info` | TEXT | JSON snapshot of `{ branch, lastHash, lastTime, lastMsg, remote }`. |
| `created_at`, `updated_at` | TEXT | Default `datetime('now')`. |

Index: `idx_repos_updated_at` (DESC).

## Migrations

Schema changes are appended as `ensureColumn()` calls. To add a column:

```js
ensureColumn('hacks', 'my_new_field', "TEXT DEFAULT ''");
```

Add it to the bottom of the `ensureColumn` block in `server/db.mjs` (after
the existing entries) and it'll be applied to existing databases on next
start. There is no versioned rollback mechanism yet — keep destructive changes
(drops, type changes) out of this path until backlog item `VS-008` establishes
transactional, versioned migrations. See [BACKUP.md](./BACKUP.md) before schema
changes. Timestamp preservation cannot reconstruct precision already lost in
an earlier release. Legacy Luma rows without saved classification inputs retain
their visibility; on the next provider fetch that choice is preserved as an
override because its original manual/automatic provenance is unknown.
