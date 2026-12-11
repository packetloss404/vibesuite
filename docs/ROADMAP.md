# Deferred roadmap (archived)

**Archived 2026-12-11 (public, MIT).** This is not an active plan. It preserves the sequence,
dependencies, and validation gates for a future resume. Start with
[ARCHIVE.md](./ARCHIVE.md), not this file.

This document orders the work in [`backlog.md`](../backlog.md). The backlog is
the source of truth for scope and completion criteria; this file owns sequence,
dependencies, validation, and rollout. Shipped work is recorded only in
[`CHANGELOG.md`](../CHANGELOG.md).

Last reconciled: 2026-12-11 (public archive). Final release: `v1.0.0`.
Deployment details were genericized for the public archive; see
[DEPLOYMENT.md](./DEPLOYMENT.md).

## Current baseline

- Deployment (original): Docker Compose on a private host, loopback listener
  behind a reverse proxy. Hostnames, IPs, and credentials are omitted.
- Access: app-native login with an HMAC-signed, HttpOnly, Secure,
  SameSite=Lax session cookie; `/healthz`, `/login`, and the login submission
  endpoint are public.
- Storage: one SQLite database bind-mounted at `/data/vibesuite.db`.
- Verification: backend/integration tests and a separate real-browser workflow
  suite cover the review findings, local assets, attention, and recovery.
- Deployed and verified: local frontend build, backup/restore commands, the
  Today attention queue, the end-to-end audit fixes, and expanded browser
  coverage (56 backend, 12 browser tests), plus the Luma source repair. See
  CHANGELOG.md.
- Remaining: authentication lifecycle, host-port restrictions, deployment-local
  repo mounts, and additional shutdown/transport integration coverage.
- Archived: repository read-only; deployment independent. See
  [ARCHIVE.md](./ARCHIVE.md).

## First day back

1. Unarchive or fork the repository; clone and read [ARCHIVE.md](./ARCHIVE.md).
2. `npm ci`, `npm test`, `npm run test:browser` on Node 22.
3. Refresh the advisories in [SECURITY.md](../SECURITY.md) before exposing it.
4. Restore a database copy and boot with `VH_WORKERS=off`.
5. Check scanner drift (Lu.ma, Devpost, headless selectors) before enabling
   workers.
6. Rotate auth credentials if the repo or deployment docs were shared.

## Milestone 1 — production foundations

Remaining scope: `VS-002`, `VS-003`, and `VS-009`.
`VS-001` and `VS-004` passed the 2026-09-04 production rollout checks. Backup
commands and recovery were verified; automatic scheduling and off-host copying
remain operational follow-ups. The four Luma sources that returned 404 were
repaired in the 2026-10-28 release.

1. **Capture rollback state.** Take a SQLite-consistent backup and record the
   currently running image identifier before changing the frontend or auth.
2. **Validate the implemented build and recovery paths.** Run the clean build,
   backend tests, browser tests, and a restore drill using `docs/BACKUP.md`.
3. **Complete authentication (`VS-002`).** Add logout UI, rate limiting, and a
   session-version or secret-rotation mechanism. Extend the HTTP tests before
   changing production credentials.
4. **Constrain the network (`VS-003`).** Apply a firewall allow rule for the
   reverse-proxy host, then verify that the proxy can reach the app listener
   while an unrelated host cannot.
5. **Configure repository mounts (`VS-009`).** Move host-specific repo roots
   into deployment-local configuration.

Exit gate:

- clean install, build, test, and audit pass;
- anonymous browser traffic reaches `/login`, anonymous API traffic gets 401,
  and authenticated UI/API traffic succeeds;
- direct network access is limited to Caddy;
- a backup can be restored into a disposable container and passes
  `PRAGMA integrity_check`;
- production becomes healthy after a restart and retains its row counts.

## Milestone 2 — integrations

Scope: `VS-005` and `VS-006`.

1. Implement the iCalendar feed first because it is read-only and has no new
   credential dependency.
2. Implement GitHub issue import behind server-side `GITHUB_TOKEN`; never send
   the token to the browser or accept it in a query string.
3. Roll each integration independently with contract tests and a feature-level
   smoke test.

Exit gate:

- the `.ics` output parses in an independent iCalendar parser and retains
  stable event UIDs across requests;
- repeated GitHub imports do not duplicate checklist items;
- missing credentials, rate limits, and upstream failures produce actionable
  UI errors without corrupting local state.

## Milestone 3 — maintainability

Scope: `VS-007`, `VS-008`, and `VS-010`.

1. Expand integration coverage around existing route, worker, static-serving,
   and shutdown behavior.
2. Establish versioned database migrations before the next destructive schema
   change; do not retrofit a migration framework during an emergency change.
3. Add a backward-compatible CSV pipe escape once fixtures define both old and
   new file behavior.

Exit gate:

- failures in auth, static exposure, worker concurrency, and shutdown are
  caught by automated tests;
- a migration can be interrupted without leaving a partially changed schema;
- legacy and newly exported CSV files both import deterministically.

## Release discipline (if resumed)

For every backlog item:

1. Add or update tests before declaring it complete.
2. Update the implementation-facing documentation in the same change.
3. Move the item out of `backlog.md` and summarize it under `Unreleased` in
   `CHANGELOG.md`.
4. Deploy with a rollback artifact, run the public auth/health smoke test, and
   inspect container health and logs.
