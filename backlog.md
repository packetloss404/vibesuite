# Backlog

Canonical list of unfinished Vibesuite work. Completed changes belong in
[`CHANGELOG.md`](./CHANGELOG.md), and delivery order belongs in
[`docs/ROADMAP.md`](./docs/ROADMAP.md). Do not duplicate completed work here.

Last reconciled: 2026-10-28 after the `r3` source-repair release.
Local build, recovery commands, attention, the end-to-end audit fixes, and the
Luma source repair are deployed and verified; see
[`docs/DEPLOYMENT.md`](./docs/DEPLOYMENT.md) for release evidence and remaining
operational follow-ups.

## Priority definitions

- **P0** — production is unsafe or unavailable; interrupt other work.
- **P1** — production hardening or reliability work; do before new integrations.
- **P2** — meaningful product or maintainability improvement.
- **P3** — useful polish with a safe workaround.

## Open work

| ID | Priority | Area | Work | Done when |
|---|---|---|---|---|
| `VS-002` | P1 | Authentication | Finish the session lifecycle and abuse controls. | The UI exposes logout; login attempts are rate-limited; credential rotation invalidates existing sessions; route-level auth tests cover browser and API behavior. |
| `VS-003` | P1 | Network | Restrict direct access to host port `6425` to the Caddy server. | The firewall rule names the Caddy source address, direct access from other hosts fails, and HTTPS through Caddy still passes the smoke test. |
| `VS-005` | P2 | Repos | Import open GitHub issues into a repo checklist. | Server-side GitHub auth uses `GITHUB_TOKEN`; imports are idempotent; closed issues are handled deliberately; API and UI tests cover success, auth failure, and rate limits. |
| `VS-006` | P2 | Calendar | Publish an iCalendar feed at `/api/calendar.ics`. | The feed includes contest start/end/due and active submission deadlines, escapes RFC 5545 values, uses stable UIDs, and has parser-backed tests. |
| `VS-007` | P2 | Testing | Add HTTP and worker integration coverage. | Extend the new HTTP/browser/provider workflow coverage to graceful shutdown and transport-level fetch bounds without production services. |
| `VS-008` | P2 | Database | Introduce versioned migrations for destructive schema changes. | Schema version is recorded, migrations run transactionally and idempotently, startup fails safely, and backup/rollback requirements are explicit. |
| `VS-009` | P2 | Deployment | Make repository scan mounts deployment-specific. | Production maps the intended host repository roots read-only, paths are configured outside tracked Compose defaults, and `/api/repos/scan` reports the expected roots. |
| `VS-010` | P3 | CSV | Define escaping for `|` inside team names and task text. | Export/import round-trips literal pipes without splitting values and remains backward-compatible with existing files. |

## Intake rules

1. Give each accepted item a stable `VS-###` ID, priority, and observable
   completion condition.
2. Put sequencing, dependencies, and rollout steps in `docs/ROADMAP.md`, not
   in this file.
3. Move shipped work to `CHANGELOG.md` in the same change that implements it.
4. Keep speculative ideas out until there is a concrete user problem and a
   testable completion condition.
