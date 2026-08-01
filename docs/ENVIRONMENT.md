# Environment variables

Every env var Vibesuite reads, in one place. None are required — the
defaults are sane for a local single-user setup. Set the ones you care
about in a `.env` (gitignored), your shell, or inline before the npm script.

## Server

| Variable | Default | Description |
|---|---|---|
| `PORT` | `9080` | Port the Hono server binds to. Always `127.0.0.1`, never public. |
| `VH_DB_PATH` | `./vibesuite.db` | SQLite file location. The file is gitignored. |
| `VH_WORKERS` | `on` | Set to `off` to boot the server without starting any scanner workers. |
| `VH_NO_SEED` | — | Set to `1` to start with an empty database (no demo seed). |
| `VH_LOG_RETENTION_DAYS` | `30` | On boot, prune `agent_log` rows older than this many days. Set to `0` to keep everything (useful for debugging). Rows with `created_at = NULL` (pre-migration seed) are always preserved. |

## Repos module (from Vibetrack)

| Variable | Default | Description |
|---|---|---|
| `VIBETRACK_SCAN` | parent of the vibesuite dir | Comma-separated directories to scan for local git repos. Each entry must be readable; missing dirs are skipped silently. |

Example: `VIBETRACK_SCAN=/path/to/projects,/path/to/other-projects npm start`

## Lu.ma scanner

| Variable | Default | Description |
|---|---|---|
| `LUMA_CALENDARS` | `genai-collective,genai-sf,oss4ai,theaibuildersdev,ai-tinkerers-sf,ai-tinkerers-seattle,ai-tinkerers-paloalto,build-club,aitinkerers` | Comma-separated list of lu.ma calendar slugs to poll. DB `sources` rows of kind=`luma` are merged into this list. |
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

- All variables are read **once at process start**. Restart the server
  (`npm start`) after editing them.
- The scanners all share one `agent_log` table; if you see noisy logs,
  use `VH_WORKERS=off` and trigger scans manually via
  `POST /api/workers/:name/run`.
