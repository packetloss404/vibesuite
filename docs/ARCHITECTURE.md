# Architecture

> **Archive-ready 2026-12-10.** Final code release `r3`; the design is
> final. See [ARCHIVE.md](./ARCHIVE.md) for resume and decommission steps.

How the merged Vibesuite fits together. One Hono server, one SQLite file,
one browser tab.

## Top-level shape

```
              ┌──────────────────────────────────────────────┐
              │             Hono (server/index.mjs)          │
              │                                              │
   fetch ───► │   auth ──► routes ──► queries (server/db.mjs)│
              │                │                            │
              │                ▼                            │
              │           SQLite (vibesuite.db)             │
              │                                              │
              │   workers   ──►  bus (server/bus.mjs)        │
              │   (luma,        │                           │
              │    headless,    ▼                           │
              │    devpost)   SSE stream → /api/log/stream  │
              └──────────────────────────────────────────────┘
                                    │
                                    ▼  allowlisted serveStatic
              ┌──────────────────────────────────────────────┐
              │   index.html                                 │
              │     React + local esbuild assets      │
              │     src/data.jsx        (bootstrap + API state)│
              │     src/components.jsx  (shared primitives)  │
              │     src/modules.jsx     (Contests, Repos, …) │
              │     src/app.jsx         (shell + router)     │
              └──────────────────────────────────────────────┘
```

## Server modules

| File | Responsibility |
|---|---|
| `server/index.mjs` | Hono app, auth middleware/routes, route handlers, static allowlist, body caps, repo scan, SSE log stream, and graceful shutdown. |
| `server/auth.mjs` | Constant-time credential comparison, HMAC-signed session tokens, and the standalone login page. |
| `server/db.mjs` | `better-sqlite3` connection, schema + idempotent `ALTER TABLE` migrations, the `queries` object (every read/mutation). |
| `server/bus.mjs` | Tiny `EventEmitter` wrapper that also appends to `agent_log`. One place, two effects. |
| `server/csv.mjs` | RFC 4180 entry import/export and field normalization. |
| `server/notifications.mjs` | Notification rules, timers, pruning, and bus subscriptions. |
| `server/source-health.mjs` | Shared source-health schema and update helpers for scanner workers. |
| `server/url-fetch.mjs` | Size-bounded public HTTP fetches with SSRF, DNS-rebinding, and redirect protection. |
| `server/workers/index.mjs` | Worker registry, state machine (`busy` / `idle` / `error`), `startAll()` / `runOne()`. |
| `server/workers/luma.mjs` | Lu.ma calendar scanner. |
| `server/workers/headless.mjs` | Puppeteer/Chromium for JS-rendered sites (Cerebral Valley, lablab.ai). |
| `server/workers/devpost.mjs` | Devpost API + HTML fallback. |
| `server/lib.mjs` | Small helpers shared by more than one worker (year parsing, etc.). |

## Data model

`vibesuite.db` is a single SQLite file with six tables. Schema lives in
`server/db.mjs` and is created on first run; new columns are added via
`ensureColumn()` so existing databases migrate forward.

| Table | Purpose |
|---|---|
| `hacks` | Tracked contests / hackathons. |
| `entries` | Your submissions. `stage = 'Submitted'` archives them out of "active". |
| `sources` | What the workers are allowed to scan. |
| `agent_log` | Append-only log of worker activity. |
| `notifications` | Read/unread in-app notifications emitted from worker and data events. |
| `repos` | Tracked local git repos (from Vibetrack). |

Indexes: `idx_hacks_source_url_key`, `idx_entries_hack_id`,
`idx_entries_contest_url_key`, `idx_sources_url_key`, `idx_repos_updated_at`,
`idx_agent_log_created_at`, `idx_notifications_created_at`, and
`idx_notifications_kind_source`.

For column-level detail see [DATA.md](./DATA.md).

## Frontend modules

The frontend uses pinned React and esbuild packages. `src/main.jsx` imports the
application, styles, display settings, and locally packaged fonts. The build
writes content-hashed assets and the HTML shell to `dist/`; the server serves
only that directory. No JSX compilation or remote runtime assets run in the
browser. Components use ES module imports and exports. The existing API
bootstrap globals remain an incremental refactoring opportunity.

| File | What it defines |
|---|---|
| `src/data.jsx` | API bootstrap state + `window.__vh_bootstrap` / `__vh_refresh` / `__vh_mut` / `__vh_toast`. Runs first. |
| `src/components.jsx` | Shared primitives: `Chip`, `Bar`, `Logo`, `Sec`, `Modal`, `ConfirmDialog`, `AgentLog`. Exported as ES modules. |
| `src/modules.jsx` | The five screens: Today, `Contests`, `Entries` (Submissions), `Repos`, `AdminPanel` (with `SourcesPanel`, `AgentAdminPanel`, `AdminLogPanel`). |
| `src/app.jsx` | Shell: `Sidebar` + `AppSwitcher` + `TopBar` + module router + keyboard shortcuts. Runs last, calls `__vh_bootstrap()` then mounts `<App />`. |

| `src/attention.jsx` | Actionable Today queue, filters, refresh and error states. |
| `src/agents.jsx` | Shared worker status context, refreshed after mutations. |
| `shared/deadlines.mjs`, `shared/attention.mjs` | Canonical deadline and attention rules used by server/UI. |
| `server/storage.mjs`, `scripts/storage.mjs` | Verified online backups and restore to a new path. |

## Cross-app linking

A submission and the local repo you're building it in are linked by git
remote: the server normalizes both URLs with the `gitRemoteKey` helper in
`server/db.mjs`, and the frontend calls the matching `repoLinkKey` to find
the match. The Submissions page
shows a "linked repo" chip on each entry; the Repos page shows a
"submission" chip per row that has a match.

## Event flow for a single page load

1. Browser hits `/`. With auth enabled, an invalid or missing session redirects
   to `/login`; a successful login sets a signed secure cookie and redirects
   back to `/`.
2. The static allowlist returns `dist/index.html` and local compiled JavaScript,
   CSS, and font assets.
3. `app.jsx` calls `__vh_bootstrap()` for contests, entries, log, calendar,
   sources, and repos before mounting the application.
4. `AgentsProvider` polls worker status every eight seconds and on refresh.
5. Today polls `/api/attention` every 30 seconds and after mutations.
6. The live log subscribes to `/api/log/stream`.
7. Cross-app actions switch to Both when needed and persist pending creation
   intent until the destination module mounts. Record links preserve selection.

## Production topology

The tracked Compose service runs as an unprivileged Node user with a read-only
root filesystem, a writable `/data` bind mount, read-only `/repos`, and a 30s
shutdown grace period. It binds `127.0.0.1:6425`; a separate Caddy server
terminates TLS and proxies `https://vibesuite.example.com` to that address.

The VPS deployment root is `/srv/vibesuite`, a copied directory rather than a
Git checkout. Source archives live under `releases/<release>/`; the local
`compose.override.yaml` selects the release image and its build context.
Relative data/repo mounts and `.env` still resolve from the deployment root.
The verified 2026-10-28 source-repair release is `r3`. See
[DEPLOYMENT.md](./DEPLOYMENT.md) for the exact paths, release process, and
rollback image.

The SQLite database is the only persistent application state. WAL mode means a
filesystem copy of only `vibesuite.db` is not a guaranteed consistent backup;
use the tested storage commands in [BACKUP.md](./BACKUP.md). Restricting host port 6425 to
the Caddy source is tracked separately as `VS-003`.
