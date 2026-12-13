# Expense Tracker

Full-stack personal finance app: income and expenses, budgets, lent money, investments, net worth, reports and CSV import/export. Invite-only accounts.

- **Frontend:** React 19 + Vite, React Router, Recharts (light/dark theme, mobile friendly)
- **Backend:** Node.js + Express 4, MongoDB (Mongoose), Zod validation
- **Hosting:** one Render free web service (Express serves the React build) + MongoDB Atlas free M0 cluster

## Features
- **Invite-only accounts.** The first account becomes the owner. After that, sign-up needs a single-use invitation code created by the owner (Invites and users page). Codes are random, stored hashed, can expire or be revoked, and are only used to register. Owners can disable users.
- **Dashboard** for any month: income, expenses, savings, budget remaining, comparison with the previous month, estimated net worth, money lent and repayments due, investment totals and recent valuation changes. Tap a figure to open the records behind it.
- **Transactions:** add, edit, delete, search, filter by month, date range, type and category. Custom categories (create, rename, remove with reassignment). Recurring transactions without duplicates. CSV import with a preview and duplicate detection, and CSV export.
- **Budgets:** per month and per category, plus an overall budget. Changing a limit applies from that month on, so past months keep their original limits. Optional carry-over of unused amounts.
- **Reports:** yearly income, expense and savings by month and category.
- **Lent money:** loans with partial repayments, interest, due dates, status (active, partly repaid, repaid, overdue), mark as repaid, archive. The balance is calculated from the loan and its repayments.
- **Investments:** manual tracking with your own platform names (add, rename, archive, remove with reassignment), quantity, price, fees, manually updated values, gain or loss. No broker connection.
- **Net worth:** other assets and liabilities (cash, savings, FD, gold, credit card dues, loans) plus investments and money lent, with a clear list of what is included.
- **Settings:** currency (INR default, Indian number and date formats), change password, sign out everywhere, download all your data (JSON), delete account.
- **Mobile first:** bottom navigation, floating add button, tables turn into cards on phones, bottom-sheet dialogs.
## Money and double counting
- Amounts are stored with two decimals and every sum is done in whole paise, so floating-point error does not build up.
- Lending money is **not** an expense. A loan counts once, as an asset (its outstanding balance) in net worth. Repayments reduce that balance and are not income.
- The income-minus-expenses running balance is **not** added to net worth. Enter your real bank and cash balances as assets instead, otherwise they would be counted twice.
- Investment values are typed in by you and are not live prices.
## Security

| Area | Measure |
| --- | --- |
| Registration | Invite only. Codes have 144 bits of randomness, are stored as SHA-256 hashes, are single-use by default, expire, and can be revoked. The first owner account needs `SETUP_TOKEN` in production |
| Passwords | bcrypt (cost 12), 8-72 chars with letter and number |
| Sessions | JWT in an `httpOnly`, `Secure`, `SameSite=Strict` cookie, 7 days. Not readable by JavaScript. Password change or "sign out everywhere" revokes all sessions (token version) |
| Brute force | 5 failed logins lock the account for 15 min. Auth endpoints limited to 20 requests / 15 min / IP. API limited to 600 / 15 min / IP. Constant-time check for unknown users |
| CSRF | SameSite=Strict plus a required `X-Requested-With` header on every non-GET request. No CORS is enabled |
| Injection | Zod validates every body and query with strict schemas (blocks NoSQL operator objects). Regex search input is escaped. CSV export neutralises spreadsheet formulas |
| Headers | Helmet with a strict CSP, HSTS in production, `x-powered-by` removed, 50 kB body limit |
| Data isolation | Every query filters by the logged-in user's ID. Tests cover cross-user access |
| Secrets | Read from environment variables. The server refuses to start in production without a 32+ character `JWT_SECRET` |

Run the tests with `npm test` (uses an in-memory MongoDB, downloaded on first run).

## Run locally

```bash
npm run install:all
cp server/.env.example server/.env     # set JWT_SECRET and MONGODB_URI
npm run dev:server                     # http://localhost:4000
npm run dev:client                     # http://localhost:5173 (proxies /api)
```

You need MongoDB locally, or use an Atlas connection string.

## Deploy free (always on)

1. **Database.** Create a free account at [MongoDB Atlas](https://www.mongodb.com/atlas), then an M0 (free) cluster.
   - Database Access: add a user with a strong password.
   - Network Access: allow `0.0.0.0/0` (Render free has no fixed IP; the database password protects it).
   - Copy the connection string and add a database name, e.g. `mongodb+srv://USER:PASS@cluster0.xxxx.mongodb.net/expense-tracker?retryWrites=true&w=majority`
2. **Code.** Push this folder to a GitHub repository.
3. **Web service.** On [Render](https://render.com), choose New > Blueprint, select the repo (it reads `render.yaml`). Set `MONGODB_URI` when asked. `JWT_SECRET` is generated automatically.
4. Open the `https://<name>.onrender.com` URL. Create the owner account and enter the `SETUP_TOKEN` value (Render > Environment) in the token field. Then open **More > Invites and users** to create codes for anyone else.

**Free tier caveat:** Render free services sleep after 15 minutes without traffic, and the first request afterwards takes about 30-50 seconds. To avoid this, create a free monitor at [UptimeRobot](https://uptimerobot.com) that requests `https://<name>.onrender.com/api/health` every 5 minutes. Atlas M0 never expires but is capped at 512 MB, which is enough for years of personal data.

## Back up your data

Use Atlas "Export" or `mongodump --uri "$MONGODB_URI"` periodically. M0 clusters don't include automated backups.

## Documentation

- [Architecture](docs/ARCHITECTURE.md): structure, data model, request flow
- [API reference](docs/API.md): every endpoint with examples
- [Deployment and operations](docs/DEPLOYMENT.md): environment variables, free hosting, backups, troubleshooting
- [Security](docs/SECURITY.md): threats and mitigations, limitations, operator checklist

## Layout

```
server/   Express API (src/routes, models, middleware) and tests
client/   React app (src/pages, components)
render.yaml   Render blueprint
```
