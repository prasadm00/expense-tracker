# Security

## Threats addressed

| Threat | Mitigation | Where |
| --- | --- | --- |
| Stolen password database | bcrypt, cost 12, per-password salt. Hash field is `select: false` | `routes/auth.js`, `models/User.js` |
| Open sign-up | Registration needs an invitation code: 144-bit random, SHA-256 hashed at rest, atomic single-use claim, expiry, revocation. Plain codes are returned once and never logged or listed. First owner needs `SETUP_TOKEN` in production | `routes/auth.js`, `routes/admin.js`, `utils/invites.js` |
| Admin misuse | Admin routes need the owner role. They expose account metadata only, never financial records. Disabled users are signed out immediately | `middleware/auth.js`, `routes/admin.js` |
| Credential guessing | 5 failures lock the account 15 min. Auth routes limited to 20 requests per 15 min per IP. A dummy hash is compared for unknown users so response time doesn't reveal valid usernames | `routes/auth.js` |
| Session theft via XSS | Cookie is `httpOnly`. Strict CSP (`script-src 'self'`). React escapes output | `middleware/auth.js`, `app.js` |
| CSRF | `SameSite=Strict` cookie, mandatory `X-Requested-With` header on writes, no CORS | `middleware/auth.js` |
| Sniffing | `Secure` cookie and HSTS in production. Render terminates TLS | `app.js` |
| NoSQL injection | Strict Zod schemas make fields plain strings or numbers. `{ "$ne": "" }` is rejected | `middleware/validate.js`, `routes/*` |
| Regex DoS / injection | Search text is escaped before building a regular expression, and limited to 100 chars | `utils/dates.js` |
| Access to other users' data | All queries filter by `user`. Other users' IDs return 404 | `routes/*` |
| JWT forgery or downgrade | Algorithm pinned to HS256. Secret must be 32+ characters | `middleware/auth.js`, `config.js` |
| Stale sessions after compromise | `tokenVersion` is checked on each request. Password change and "sign out everywhere" increment it | `middleware/auth.js` |
| CSV formula injection | Cells starting with `= + - @` are prefixed with `'` on export and the prefix is removed on import | `utils/csv.js` |
| Malicious CSV import | 1 MB / 2000 row limit, per-row validation, preview before save, imported only into the caller's own account | `routes/transactions.js` |
| Oversized or malformed requests | 50 kB JSON limit, field length limits, amount and date range checks | `app.js`, `routes/*` |
| Information leakage | Generic login error message. 500 responses hide details. `x-powered-by` removed | `middleware/error.js` |
| Clickjacking | CSP `frame-ancestors 'none'` | `app.js` |
| Vulnerable dependencies | `npm audit` reports 0 issues at release time | |

## Known limitations

- Data is not encrypted at rest by the app. Atlas encrypts storage at rest, and traffic uses TLS.
- No email-based password reset and no two-factor authentication. A forgotten password cannot be recovered; the data owner would have to reset the hash in the database.
- Rate limiting is per IP and held in memory (one instance).
- Atlas network access is open to all IPs (`0.0.0.0/0`) because Render's free tier has no static IP. Use a strong, unique database password.
- Sessions last 7 days with no sliding refresh. Users must sign in again after that.

- Money is stored as 2-decimal numbers (not integers). Sums use integer paise, but MongoDB's own `$sum` runs in floating point and is rounded afterwards.
- The invitation-code and login rate limits are per IP and in memory.
- Not a bank-grade or audited system. Review the settings above before exposing it publicly.
## Operator checklist

- [ ] `JWT_SECRET` is random, 32+ characters, and not committed to git
- [ ] `.env` files are not committed (covered by `.gitignore`)
- [ ] Atlas database user has a strong, unique password and only the `readWrite` role on this database
- [ ] `SETUP_TOKEN` set before first start in production, and the owner account created straight away
- [ ] Invitation codes sent over a private channel, with short expiry
- [ ] `ALLOW_REGISTRATION=false` if you want to stop all sign-ups temporarily
- [ ] `npm audit` run periodically in `server/` and `client/`
- [ ] Database exported periodically

## Reporting a vulnerability

This is a personal project. Open a private issue or contact the maintainer directly. Please don't post exploit details publicly.
