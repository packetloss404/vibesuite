# Environment variables

> **Archived 2026-12-11 (public, MIT).** `.env.example` is the template. Production secrets
> live only in `/srv/vibesuite/.env` (mode `600`) on the VPS, never in Git.

Every env var Vibesuite reads, in one place. None are required for a local,
loopback-only process. Authentication variables become mandatory as a group
when login is enabled, and the deployed Compose service supplies its own port,
host, database, and scan-path defaults. Set local overrides in a `.env`
(gitignored), your shell, or inline before the npm script.

## Server

| Variable | Default | Description |
|---|---|---|
| `PORT` | `9080` | Port the Hono server listens on. |
| `HOST` / `VH_HOST` | `127.0.0.1` | Bind address. Set `HOST=0.0.0.0` only when a trusted reverse proxy or firewall controls access. |
| `VH_DB_PATH` | `./vibesuite.db` | SQLite file location. The file is gitignored. |
| `VH_WORKERS` | `on` | Set to `off` to boot the server without starting any scanner workers. |
| `VH_NO_SEED` | — | Set to `1` to start with an empty database (no demo seed). |
| `VH_LOG_RETENTION_DAYS` | `30` | On boot, prune `agent_log` rows older than this many days. Set to `0` to keep everything (useful for debugging). Rows with `created_at = NULL` (pre-migration seed) are always preserved. |
| `VIBESUITE_AUTH_USER` | — | Optional login username. Set together with `VIBESUITE_AUTH_PASSWORD` for proxy/public deployments. `/healthz` remains unauthenticated. |
| `VIBESUITE_AUTH_PASSWORD` | — | Optional login password. The server refuses to start if only one auth value is set. |
| `VIBESUITE_SESSION_SECRET` | — | Random 32+ character secret used to sign login sessions. Required when authentication is enabled. |
| `VIBESUITE_SESSION_TTL_SECONDS` | `43200` | Login session lifetime in seconds; minimum 15 minutes. |

When auth is enabled, the three credential/session values must all be present.
The password is compared in constant time; it is not stored in SQLite. Session
tokens are HMAC-signed, are delivered only in an HttpOnly/Secure/SameSite=Lax
cookie, and become invalid when the username, expiry, or session secret changes.

## Repos module (from Vibetrack)

| Variable | Default | Description |
|---|---|---|
| `VIBETRACK_SCAN` | parent of the vibesuite dir | Comma-separated directories to scan for local git repos. Each entry must be readable; missing dirs are skipped silently. |

Example: `VIBETRACK_SCAN=/path/to/projects,/path/to/other-projects npm start`

## Lu.ma scanner

| Variable | Default | Description |
|---|---|---|
| `LUMA_CALENDARS` | `genai-collective,genai-sf,oss4ai,theaibuildersdev,aitinkerers,buildercommunityanz` | Comma-separated fallback list of lu.ma calendar slugs to poll. It is used only while the `sources` table has no `luma` rows; once rows exist they are the complete list, so deleting a source actually stops that scan. The old per-city AI Tinkerers slugs redirect to `aitinkerers`; Build Club's calendar is at `buildercommunityanz`. |
| `LUMA_INTERVAL_MS` | `1800000` (30 min) | How often the worker fires while the server is running. |

## Headless scanner (Puppeteer + Chromium)

| Variable | Default | Description |
|---|---|---|
| `HEADLESS_INTERVAL_MS` | `7200000` (2h) | How often the worker fires. |
| `HEADLESS_ON_START` | `1` | Set to `0` to skip the first run on server boot and wait for the first interval. |

The headless worker only runs for sources that are enabled in the `sources`
table. Today those are `cerebralvalley.ai/hackathons` and `lablab.ai/event`.

## Devpost scanner

| Variable | Default | Description |
|---|---|---|
| `DEVPOST_MAX_PAGES` | `2` | Capped 1..10. Number of pages to request per filter combination. |
| `DEVPOST_SEARCH_TERMS` | `ai,agent,agents,vibe coding` | Comma-separated terms to search for (first 8 are used). |
| `DEVPOST_REQUEST_DELAY_MS` | `750` | Polite delay between API requests. |
| `DEVPOST_CONCURRENCY` | `4` | Capped 1..8. How many API requests run in parallel per cycle. Lower it if you see rate limits. |
| `DEVPOST_INTERVAL_MS` | `3600000` (1h) | How often the worker fires. |

## Notes

- Storage commands use `VH_DB_PATH` for the source and `VH_BACKUP_DIR` for the
  backup directory when explicit options are omitted. `VH_BACKUP_DIR` defaults
  to `backups`; use `/data/backups` in Docker. See [BACKUP.md](./BACKUP.md).
- `PUPPETEER_EXECUTABLE_PATH` selects the browser executable for headless scans
  and browser regression tests. The production image uses `/usr/bin/chromium`.
- `NODE_ENV` is set to `production` in the image and substituted into the
  frontend at build time; it is not a runtime behaviour toggle.

- All variables are read **once at process start**. Restart the server
  (`npm start`) after editing them.
- The scanners all share one `agent_log` table; if you see noisy logs,
  use `VH_WORKERS=off` and trigger scans manually via
  `POST /api/workers/:name/run`.

## Docker Compose deployment

Tracked `compose.yaml` intentionally differs from local defaults:

| Setting | Compose value |
|---|---|
| Listener | `127.0.0.1:6425` → container `6425` |
| `HOST` | `0.0.0.0` inside the container |
| `VH_DB_PATH` | `/data/vibesuite.db` |
| `VH_NO_SEED` | `1` |
| `VIBETRACK_SCAN` | `/repos` |

The deployment-local `.env` must provide `VIBESUITE_AUTH_USER`,
`VIBESUITE_AUTH_PASSWORD`, and `VIBESUITE_SESSION_SECRET`; keep its permissions
restricted and never commit it. `./data` must be writable by container UID/GID
1000. `./repos` is mounted read-only and is only a placeholder until the
deployment maps the intended host repository roots. A reverse proxy terminates
TLS in front of this loopback listener, which is why the application can safely
issue Secure cookies while speaking HTTP on the private hop.

On the deployment host, run Compose from the deployment root. Its `.env`
supplies the authentication values (keep it mode `600`); do not replace it with
an example file. The local `compose.override.yaml` selects the deployed image
and release build directory while retaining these settings and mounts. A shell variable
does not override the hardcoded `VH_DB_PATH` in Compose: database recovery must
set that container environment value in the override. Preserve its image/build
fields when doing so. See [DEPLOYMENT.md](./DEPLOYMENT.md).
