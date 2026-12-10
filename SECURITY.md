# Security policy

**Archive-ready 2026-12-10.** This project receives no security updates once
archived. There is no active maintainer.

## Known dependency advisories

The archived lockfile (`package-lock.json`, last resolved 2026-10-29) reports
**7 advisories: 2 moderate and 5 high** under `npm audit --omit=dev`:

| Package | Advisory | Fixed by |
|---|---|---|
| `hono` | `hono/jsx` renders plain strings unescaped in boundary components (XSS). This app does not use `hono/jsx`, but upgrade anyway. | `hono` 4.13.24+ |
| `@hono/node-server` | `serveStatic` decodes the request path twice, bypassing middleware on static paths. Relevant to the static allowlist. | `@hono/node-server` 2.1.11+ (major) |
| `puppeteer` / `puppeteer-core` | Inherited from `chromium-bidi` / `zod`. Test and headless-scan only. | `puppeteer` 25.19.0+ |
| `chromium-bidi` / `zod` | Zod memory exhaustion via oversized constrained collections. | Update the puppeteer chain together; `zod` 4.6.7+ where compatible |
| `ws` | Denial-of-service in older `ws`. | `ws` 8.23.2+ |

The live deployment remains on `vibesuite-release:r3` and is private,
authenticated, and loopback-proxied. That does not make the advisories harmless;
if the project is resumed, refresh the dependencies and re-run the suites before
exposing it again.

## If you resume

1. `npm install` with the current ranges, or bump the packages above explicitly.
2. Run `npm audit --omit=dev` until the moderate/high set is clear or
   consciously accepted.
3. Run `npm test` (56) and `npm run test:browser` (12).
4. Re-check the static allowlist tests and the auth/login flow.
5. Rotate the production auth password and session secret if the repository or
   deployment docs were shared.

## Reporting

There is no active security contact while the project is archived. If it is
unarchived, open a private security advisory on the repository. Never paste
credentials, `.env` contents, session cookies, or database dumps into an issue.
