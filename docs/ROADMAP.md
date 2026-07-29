# Roadmap

Things on the list, grouped by effort. Not a commitment — a menu.

## Tonight (small, low-risk, immediate value)

1. **`/api/log` retention.** `agent_log` grows forever today. Add a
   `VH_LOG_RETENTION_DAYS` env (default `30`) and a startup-time prune
   that drops rows older than the cutoff. One new function in `db.mjs`
   and a one-line call from `index.mjs`.

2. **Toast for failed mutations.** `window.__vh_mut` rejects on non-OK
   responses, but the modal forms don't `await` / catch it — a 4xx is
   silent today. Wrap the form `onSubmit` handlers in a try/catch that
   pipes the error to `window.__vh_toast(message, 'bad')`.

3. **Keyboard shortcut for the app switcher.** Add `g 1` / `g 2` / `g 3`
   (Vibehack / Both / Vibetrack) to the existing `g`-prefix shortcut
   handler in `src/app.jsx`. Two lines, no new components.

4. **"Test connection" on each source row.** For each row in the Admin →
   Sources panel, a small "ping" button that does a 5-second HEAD on
   the URL and reports back via toast. Helps debug "why isn't my luma
   calendar picking anything up" without having to read the log.

5. **One-click hide for noisy hosts.** The luma worker already soft-
   excludes `Meetup` / `Tinkerers` / `Build Club` etc., but the seed
   data and first-run examples still show a couple of them. Add a
   "hide all meetups" button in the Admin sources panel that calls
   `PATCH /api/hacks/visibility` for each known-noisy host.

## By end of week (real features, real work)

1. **Real test suite.** `node --test` is built in, no transpiler
   needed. Start with `server/lib.mjs` (pure functions, trivial), then
   `server/db.mjs` with a temp-file fixture, then fixture HTML/JSON
   snapshots for each scanner so parse rules are pinned. Wire
   `npm test` to run them. Stops the "scanner silently rots when the
   upstream site changes" failure mode.

2. **Notifications.** The bus already broadcasts on every worker event.
   Add a small in-app notification system (toast, with optional browser
   `Notification` API) for: new event matching a tag, tracked contest
   starts in <24h, submission deadline in <48h, worker error.
   Configurable in the Tweaks panel.

3. **Import a repo's open GitHub issues as todos.** `GET /api/repos/:id/issues?token=…`
   fetches the repo's open issues via the GitHub API; the Repos page
   shows a "import issues" button next to the checklist. Closes the
   "I have 14 things to do and they're in GitHub, not Vibesuite" gap.

4. **`.ics` calendar feed.** `GET /api/calendar.ics` returns an
   iCalendar feed of every contest start / end / due and every
   submission deadline. Trivial to write (one text template), big UX
   win for "when is the next deadline" — subscribe in any calendar app
   and it just works.

5. **CSV import / export for entries.** Bulk-load a season of past
   submissions (migrating from another tool), or export this season
   for a retrospective. Server: two new routes that read / write
   `entries`. Frontend: a "import / export" button on the Submissions
   page.

## To remove (pisses me off)

**The `window.__vh_agents` global.** `Sidebar` polls `/api/workers/status`
every 8 seconds and stashes the result on `window.__vh_agents`, which is
then read by `AgentAdminPanel` and `AdminLogPanel` via
`window.__vh_agents || []`. It's the only piece of state in the entire
app that bypasses React's data flow, and the only reason it exists is
"I didn't want to add a Context provider for two reads." Every time I
open `AdminLogPanel` I have to remember the magic global exists. The
fix is a one-component context (`AgentsProvider`) and a 3-line `useContext`
in each consumer. Cheap. Ugly global gone.

## Done

See [CHANGELOG.md](../CHANGELOG.md) for what's already shipped.
