# Roadmap

Things on the list, grouped by effort. Not a commitment — a menu.

## Tonight (small, low-risk, immediate value)

1. ~~**`/api/log` retention.**~~ **DONE.** `VH_LOG_RETENTION_DAYS=30` env,
   `pruneAgentLog()` runs on boot. Null-`created_at` rows (pre-migration
   seed) are preserved.

2. ~~**Toast for failed mutations.**~~ **DONE** in the code-audit pass.

3. ~~**Keyboard shortcut for the app switcher.**~~ **DONE.** `g 1/2/3`
   toggles Vibehack / Both / Vibetrack. Also added `meta/ctrl/alt`
   guard so browser shortcuts (Cmd-1, Cmd-2 for tab switching) keep
   working.

4. ~~**"Test connection" on each source row.**~~ **DONE.** A `ping`
   button in the Admin → Sources tab. HEAD with 5s AbortController
   timeout, reports via toast. For luma slugs, resolves to
   `https://lu.ma/<slug>`.

5. ~~**One-click hide for noisy hosts.**~~ **DONE.** "hide all meetups"
   button in the Admin sources panel. Matches the luma worker's noise
   patterns (meetup, happy hour, tinkerers, build club, founders,
   summit, panel) and hides every contest whose host field matches.

## By end of week (real features, real work)

1. ~~**Real test suite.**~~ **DONE.** `npm test` runs `node --test`
   on `test/`. Three test files: `lib.test.mjs` (16 tests on
   `server/lib.mjs`), `db.test.mjs` (10 tests on `server/db.mjs` with
   a temp-file fixture), `csv.test.mjs` (8 tests on `server/csv.mjs`
   round-trip + edge cases). 24 tests, 24 passing.

2. ~~**Notifications.**~~ **DONE.** New `notifications` table; rules
   engine in `server/notifications.mjs` subscribes to the bus and
   fires `event_new`, `worker_error`, `event_soon` (within 24h of
   start), `submission_soon` (within 48h of deadline). The bell in
   the top bar shows them with a per-kind color, an unread count
   badge, and auto-marks as read on click. Polls every 20s for the
   badge, and the soon-rules re-check every 30 min.

3. **Import a repo's open GitHub issues as todos.** `GET /api/repos/:id/issues?token=…`
   fetches the repo's open issues via the GitHub API; the Repos page
   shows a "import issues" button next to the checklist. Closes the
   "I have 14 things to do and they're in GitHub, not Vibesuite" gap.
   (Needs real GitHub auth — the URL sketch in the entry is a lie; the
   real auth would be a `GITHUB_TOKEN` env var + a header on the
   server-side fetch.)

4. **`.ics` calendar feed.** `GET /api/calendar.ics` returns an
   iCalendar feed of every contest start / end / due and every
   submission deadline. Trivial to write (one text template), big UX
   win for "when is the next deadline" — subscribe in any calendar app
   and it just works.

5. ~~**CSV import / export for entries.**~~ **DONE.** RFC 4180
   round-trip in `server/csv.mjs`. `GET /api/entries/export.csv`
   downloads a file; `POST /api/entries/import` accepts a CSV body.
   Sub-list fields (team, tasks) are pipe-separated inside a single
   cell so the file stays spreadsheet-friendly. Tasks use `[x]` prefix
   for done. The Submissions page gets `export CSV` and `import CSV`
   buttons in the actions bar.

## To remove (pisses me off)

**Nothing on this list right now.** Cleared out by earlier passes. If
something new starts to bug you, drop it here.

## Done

See [CHANGELOG.md](../CHANGELOG.md) for what's already shipped.
