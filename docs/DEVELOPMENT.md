# Development

The full local-dev loop, conventions, and the things that bite on Windows.

## First-time setup

```bash
git clone git@github.com:packetloss404/vibesuite.git
cd vibesuite
npm install
npm start           # or: npm run dev  (watch mode)
```

Then open http://127.0.0.1:9080. Health check at `/healthz`.

`npm start` runs `node server/index.mjs`. `npm run dev` is the same with
`--watch`, so it restarts on any change under `server/`. The frontend
**is not** watched — reload the browser tab to pick up changes to `src/*.jsx`
or `index.html`. That's intentional: there's no bundler in the loop.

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

- React 18 via `unpkg.com`, JSX transpiled in-browser by
  `@babel/standalone`. There is no build step. There is no `npm run build`.
- The four `<script type="text/babel" src="…">` tags in `index.html` are
  loaded in order: `data.jsx`, `components.jsx`, `modules.jsx`, `app.jsx`.
  Order matters — `data.jsx` defines `__vh_bootstrap`, which `app.jsx`
  awaits before rendering.
- Every component is attached to `window` at the bottom of its file (see
  `components.jsx` for the pattern: `Object.assign(window, { Chip, Bar, … })`).
  This is the cheap-and-cheerful way to make components and helpers
  visible across the four files without an `import` system.
- If you add a new component, give it a `Window` slot AND `import` /
  reference it from where it's used. The `window.X` assignment is for
  cross-file discovery; inside a single file you can still reference
  the binding directly.
- Styling: all CSS lives in `index.html` as a single `<style>` block.
  Tokens (colors, sizes, fonts) are CSS variables under `:root`. Three
  accent variants (`indigo` / `green` / `amber`), three density variants
  (`comfortable` / `standard` / `compact`), and a `light` / `dark` theme
  are toggled by `data-accent` / `data-density` / `data-theme` on
  `<html>`. When adding a new color, define it for **both** themes
  (light is the default under `:root`, dark overrides under
  `html[data-theme="dark"]`) so the swap doesn't break contrast.
- New modal forms: use the `Modal` primitive. It handles focus trap,
  escape, body scroll lock, and return focus for you.

### Git workflow

- Feature work on its own branch off `main`:
  `git checkout -b tlc/<short-slug> main`.
- One focused commit per branch. Use `--no-ff` when merging into `main`
  to keep the feature visible in history.
- Conventional commit messages: short subject line, blank line, then
  a paragraph that explains *why*, not *what*. Bullets are fine for
  multiple fix-points.

## Common gotchas

- **Frontend looks blank, console says "X is not defined"** — the script
  you added a component to loaded before the file that defines it. Move
  the `Object.assign(window, { … })` line to the bottom of the file and
  make sure the `<script>` order in `index.html` puts the definer first.
- **Scanner added nothing** — `mentionsYear` / `isPastEvent` filter is
  dynamic now, but the source might still be disabled in the `sources`
  table. Check `GET /api/sources` and look at the `enabled` field plus
  the bot-status pill in Admin → Sources.
- **`npm run dev` didn't reload after a server change** — the `--watch`
  flag is process-level; it doesn't pick up new files added while it's
  running. `Ctrl+C` and restart.
- **Editing `index.html` and seeing nothing change** — your browser is
  serving from cache. Hard-reload (Ctrl+Shift+R) or open DevTools →
  Network → "Disable cache".
- **CSV import split a task in two** — `team` and `tasks` cells are
  pipe-separated (`ila|m.lin|d.okon`; `[x] one|two|three`). If a task
  text contains a `|`, the import treats it as two tasks. Re-export
  the CSV to see what came through, then either remove the pipe from
  the source text or escape it (currently no escape mechanism — it's a
  known limitation of the format).

## Testing

`npm test` runs `node --test "test/**/*.test.mjs"`. The suite covers:

- `test/lib.test.mjs` — `server/lib.mjs` (year / URL helpers). 16
  tests, pure functions, no setup.
- `test/db.test.mjs` — `server/db.mjs`. Runs against a temp-file
  SQLite with `VH_NO_SEED=1`. Covers log retention, hack/entry
  CRUD, canonical URL normalization, `gitRemoteKey`, deadline
  parsing. 10 tests.
- `test/csv.test.mjs` — `server/csv.mjs`. Round-trip, escaping,
  clamping, blank rows, missing titles. 8 tests.

When adding a new test file: put it under `test/` with a `.test.mjs`
suffix, and the glob picks it up automatically. Use `node:test` and
`node:assert/strict` (no transpiler needed; Node 20+).

When adding tests that need the DB: set `process.env.VH_DB_PATH` to a
temp path *before* the dynamic `import('../server/db.mjs')` — ESM
hoists `import` statements to the top of the module, so a static
`import` would race the env-var set. The `test/db.test.mjs` file is
the canonical example.
