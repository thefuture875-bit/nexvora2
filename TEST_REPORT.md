# Test report — 24 December 2026
Environment: Node 22.24, no access to the npm registry.

## Passed
- `npm test`: 16/16 (body limit, content types, origin, invalid input, missing SMTP, send failure, rate limiting). SMTP and Redis are mocked.
- Syntax parse of 26 TS/TSX files (not a type check).

## Failed / blocked
| Command | Result |
|---|---|
| npm install | ENOTFOUND registry.npmjs.org |
| npm run lint | eslint not installed |
| npm run typecheck | fails here: dependencies and their types are missing |
| npm run build | next not installed |
| npm audit | no lockfile |

## Not tested
package-lock.json (NOT generated), browser checks (routes, RTL/LTR, links, mobile, form UI), real SMTP delivery, real Upstash, the Next.js route wrapper and nodemailer 10 integration.

## Dependencies (from web search, not from install or audit)
next ^15.5.31 (15 Dec 2026 security release), nodemailer ^10.6.7 (bundled types; @types/nodemailer removed).
TypeScript kept on 5.9 as a conservative choice. React, @types/*, and ESLint ranges were not re-verified.

## Before deployment
1. `npm install`, commit package-lock.json.
2. `npm run lint && npm run typecheck && npm test && npm run build && npm audit`
3. Check both languages in a browser, including mobile and form errors.
4. Set SMTP and confirm a real message arrives. Set Upstash for a shared rate limit.
