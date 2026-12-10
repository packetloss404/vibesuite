# Development

> **Archive-ready 2026-12-10.** The repository is prepared to be read-only. Use
> [ARCHIVE.md](./ARCHIVE.md) for the fresh-clone and resume runbook. Node 22 is
> the verified target (see `.nvmrc`); there is no CI, so run both test suites.

The full local-dev loop, conventions, and the things that bite on Windows.

## First-time setup

```bash
git clone git@github.com:packetloss404/vibesuite.git
cd vibesuite
npm ci
npm run build
npm start           # or: npm run dev  (watch mode)
```

Then open http://127.0.0.1:9080. Health check at `/healthz`.

`npm start` serves an existing build and fails with a clear error if `dist/`
is missing. `npm run build` compiles the frontend. `npm run dev` builds and
watches frontend inputs and runs the backend in Node watch mode; refresh the
browser after an edit. The production image compiles assets in a separate
build stage.

## Recommended git config (Windows especially)

The repo pins LF line endings via `.editorconfig` and `.gitattributes`.
To stop seeing every file as "modified" on a fresh clone, set this in the
repo (not global):

```bash
git config core.autocrlf false   # or "input"; not "true"
git config core.fileMode false
```

- `core.autocrlf = true` converts LF → CRLF on checkout, which produces
  the noisy "LF will be replaced by CRLF the next time Git touches it"
  warning and the spurious 100755 ↔ 100644 mode changes that Windows
  users see on every clone.
- `core.fileMode = false` ignores the cross-platform executable-bit
  changes. Safe here — no shell scripts rely on the bit.

## Conventions

### Server

- ES modules only. File extension `.mjs`. No TypeScript, no CommonJS.
- All routes live in `server/index.mjs`. Shared helpers used by more than
  one worker go in `server/lib.mjs`.
- All DB reads/writes go through the `queries` object in `server/db.mjs`.
  Don't `db.prepare(...)` inline in a route — it'll bypass the migration
  layer and the response shape.
- New columns: add them with `ensureColumn(table, column, "TEXT DEFAULT ''")`
  in `db.mjs`. Existing databases pick it up on next start. The `IF NOT
  EXISTS` table create is idempotent; the `ensureColumn` calls are too.
- Workers: each file in `server/workers/` exports `run()` and optional
  `start()` / `stop()`. `startAll()` is called once on boot unless
  `VH_WORKERS=off`. Status is tracked by `track()` in `workers/index.mjs`.

### Frontend

- React components use explicit ES imports/exports. `src/main.jsx` is the
  bundle entry point; `src/agents.jsx` owns the shared worker context.
- Styles live in `src/styles.css`; `index.html` is the shell template. The
  build injects hashed asset references into `dist/index.html`. Do not edit
  generated files or remove the `app-assets` template marker.
- React, esbuild, Inter and JetBrains Mono are pinned in the lockfile. The
  browser loads all runtime assets locally.
- Colors and density still use CSS variables and `data-theme`, `data-accent`,
  and `data-density` attributes. Check both themes and narrow screens.
- Use the shared Modal primitive for forms and `subscribeNew` for pending
  creation actions. Cross-app navigation must preserve the intended record
  or action when changing app modes.
- Deadline rules live in `shared/deadlines.mjs`; do not independently parse
  freeform dates in new attention or notification code.

### Git workflow

- Feature work on its own branch off `main`:
  `git checkout -b tlc/<short-slug> main`.
- One focused commit per branch. Use `--no-ff` when merging into `main`
  to keep the feature visible in history.
- Conventional commit messages: short subject line, blank line, then
  a paragraph that explains *why*, not *what*. Bullets are fine for
  multiple fix-points.

## Common gotchas

- **Frontend looks blank** — check the browser console for import errors and
  run `npm run build`. The backend serves `dist/`, not source JSX.
- **Scanner added nothing** — `mentionsYear` / `isPastEvent` filter is
  dynamic now, but the source might still be disabled in the `sources`
  table. Check `GET /api/sources` and look at the `enabled` field plus
  the bot-status pill in Admin → Sources.
- **`npm run dev` didn't reload after a server change** — the `--watch`
  flag is process-level; it doesn't pick up new files added while it's
  running. `Ctrl+C` and restart.
- **Editing frontend files and seeing nothing change** — run the frontend
  watcher with `npm run dev`, or rebuild then reload.
- **CSV import split a task in two** — `team` and `tasks` cells are
  pipe-separated (`ila|m.lin|d.okon`; `[x] one|two|three`). If a task
  text contains a `|`, the import treats it as two tasks. Re-export
  the CSV to see what came through, then either remove the pipe from
  the source text or escape it (currently no escape mechanism — it's a
  known limitation of the format).

## Testing

`npm test` runs unit and integration tests under `test/` and `server/`, using
`node:test` and temporary SQLite databases. Besides helper coverage, complete
workflows cover HTTP CSV round-trips, restart timestamp preservation, real
notification generation, repeat scans, worker errors/overlap, authentication,
attention rules, live WAL backups, checksums, retention, and recovery refusal.

`npm run test:browser` first builds local assets, then runs Puppeteer against
an isolated server/database. It blocks external asset requests and covers all
five screens, app-switcher mode persistence and keyboard shortcuts, display
settings, the notification lifecycle, contest/submission/repo/source CRUD,
task toggles, CSV import and export, cross-app record links, search, worker
failure feedback, and 390px layouts. Install Chrome with
`npx puppeteer browsers install chrome`, or set `PUPPETEER_EXECUTABLE_PATH`;
installed Chrome/Edge is detected on Windows. Screenshots are written to the
ignored `test-results/` directory.

Put broadly reusable unit tests under `test/`; colocate server-specific
security and regression tests under `server/`. In both locations use the
`.test.mjs` suffix so the package script discovers them; browser tests live separately under `browser-tests/`. Use `node:test` and
`node:assert/strict` (no transpiler needed; Node 20+).

When adding tests that need the DB: set `process.env.VH_DB_PATH` to a
temp path *before* the dynamic `import('../server/db.mjs')` — ESM
hoists `import` statements to the top of the module, so a static
`import` would race the env-var set. The `test/db.test.mjs` file is
the canonical example.

## Recovery

Use `npm run db:backup`, `npm run db:restore`, and `npm run db:verify`. See
[BACKUP.md](./BACKUP.md) for safe paths, retention, and a recovery drill.

## Production container

The tracked `Dockerfile` and `compose.yaml` define the container shape.
Production runs from `/srv/vibesuite` on `127.0.0.1`, with a deployment-local
`compose.override.yaml` selecting archived release source and image. The VPS
directory has no Git checkout: pushing main does not deploy it. Use the
procedure in [DEPLOYMENT.md](./DEPLOYMENT.md), including its backup and rollback
steps, for each release.

Before starting Compose, create a deployment-local `.env` containing all three
auth values documented in [ENVIRONMENT.md](./ENVIRONMENT.md). Do not commit it.
The repository mount in tracked Compose is a safe placeholder; point it at the
intended host repo roots through deployment-local configuration before relying
on repo scans.

Release verification covers container health, public authentication, all five
screens, local frontend assets, protected source paths, and record preservation.
The 2026-10-28 source-repair release passed 56 backend and 12 browser workflow
tests; the earlier 2026-10-28 release passed 55 and 12, and 2026-09-04 passed
50 and 4. Each was followed by the production checks recorded in the deployment
runbook.

Deployment is not a substitute for version control: reconcile and commit the
working tree separately, and record user-visible changes in `CHANGELOG.md`.
