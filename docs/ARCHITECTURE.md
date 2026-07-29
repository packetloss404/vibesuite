# Architecture

How the merged Vibesuite fits together. One Hono server, one SQLite file,
one browser tab.

## Top-level shape

```
              ┌──────────────────────────────────────────────┐
              │             Hono (server/index.mjs)          │
              │                                              │
   fetch ───► │   routes  ──►  queries (server/db.mjs)       │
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
                                    ▼  serveStatic
              ┌──────────────────────────────────────────────┐
              │   index.html                                 │
              │     React + Babel-standalone (no build)      │
              │     src/data.jsx        (bootstrap + seed)   │
              │     src/components.jsx  (shared primitives)  │
              │     src/modules.jsx     (Contests, Repos, …) │
              │     src/app.jsx         (shell + router)     │
              └──────────────────────────────────────────────┘
```

## Server modules

| File | Responsibility |
|---|---|
| `server/index.mjs` | Hono app, route handlers, static serving, body cap, repo scan, SSE log stream. |
| `server/db.mjs` | `better-sqlite3` connection, schema + idempotent `ALTER TABLE` migrations, the `queries` object (every read/mutation). |
| `server/bus.mjs` | Tiny `EventEmitter` wrapper that also appends to `agent_log`. One place, two effects. |
| `server/workers/index.mjs` | Worker registry, state machine (`busy` / `idle` / `error`), `startAll()` / `runOne()`. |
| `server/workers/luma.mjs` | Lu.ma calendar scanner. |
| `server/workers/headless.mjs` | Puppeteer/Chromium for JS-rendered sites (Cerebral Valley, lablab.ai). |
| `server/workers/devpost.mjs` | Devpost API + HTML fallback. |
| `server/lib.mjs` | Small helpers shared by more than one worker (year parsing, etc.). |

## Data model

`vibesuite.db` is a single SQLite file with five tables. Schema lives in
`server/db.mjs` and is created on first run; new columns are added via
`ensureColumn()` so existing databases migrate forward.

| Table | Purpose |
|---|---|
| `hacks` | Tracked contests / hackathons. |
| `entries` | Your submissions. `stage = 'Submitted'` archives them out of "active". |
| `sources` | What the workers are allowed to scan. |
| `agent_log` | Append-only log of worker activity. |
| `repos` | Tracked local git repos (from Vibetrack). |

Indexes: `idx_hacks_source_url_key`, `idx_entries_hack_id`,
`idx_entries_contest_url_key`, `idx_sources_url_key`, `idx_repos_updated_at`,
`idx_agent_log_created_at`.

For column-level detail see [DATA.md](./DATA.md).

## Frontend modules

The frontend is intentionally buildless: React 18 + Babel-standalone loaded
from `unpkg.com`, with our four `.jsx` files mounted as `<script type="text/babel">`
in order. See [DEVELOPMENT.md](./DEVELOPMENT.md) for the no-build conventions.

| File | What it defines |
|---|---|
| `src/data.jsx` | Seed data + `window.__vh_bootstrap` / `__vh_refresh` / `__vh_mut` / `__vh_toast`. Runs first. |
| `src/components.jsx` | Shared primitives: `Chip`, `Bar`, `Logo`, `Sec`, `Modal`, `ConfirmDialog`, `AgentLog`. Each is attached to `window` so other files can reference it. |
| `src/modules.jsx` | The four routes: `Contests`, `Entries` (Submissions), `Repos`, `AdminPanel` (with `SourcesPanel`, `AgentAdminPanel`, `AdminLogPanel`). |
| `src/app.jsx` | Shell: `Sidebar` + `AppSwitcher` + `TopBar` + module router + keyboard shortcuts. Runs last, calls `__vh_bootstrap()` then mounts `<App />`. |

## Cross-app linking

A submission and the local repo you're building it in are linked by git
remote: the server normalizes both URLs to a canonical key
(`server/lib.mjs` + the `gitRemoteKey` helper in `db.mjs`), and the frontend
calls the same `repoLinkKey` to find the match. The Submissions page
shows a "linked repo" chip on each entry; the Repos page shows a
"submission" chip per row that has a match.

## Event flow for a single page load

1. Browser hits `/` → static serving returns `index.html`.
2. React, ReactDOM, and Babel-standalone load from unpkg.
3. `data.jsx` runs first and starts `__vh_bootstrap()` — six parallel
   `fetch()` calls to `/api/hacks`, `/api/entries`, `/api/log`,
   `/api/calendar`, `/api/sources`, `/api/repos`. The results are written
   onto `window.{HACKS,ENTRIES,AGENT_LOG,MONTH,CAL_EVENTS,SOURCES,REPOS}`.
4. `components.jsx`, `modules.jsx`, `app.jsx` load in order.
5. `app.jsx` awaits the bootstrap promise, then renders `<App />`.
6. The App's `Sidebar` polls `/api/workers/status` every 8 seconds and
   stashes the latest on `window.__vh_agents` for `AgentAdminPanel`.
7. `Components.jsx`'s `AgentLog` opens an `EventSource` to
   `/api/log/stream` for live log updates.
