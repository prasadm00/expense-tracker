# API reference

Base path: `/api`. All bodies and responses are JSON unless noted.

## Conventions

- **Authentication:** a session cookie (`et_session`) is set by `register` and `login`. Browsers send it automatically. Other clients must keep the cookie.
- **CSRF header:** every `POST`, `PUT` and `DELETE` must include `X-Requested-With: XMLHttpRequest`, otherwise the server returns `403`.
- **Dates:** `YYYY-MM-DD`. **Months:** `YYYY-MM`.
- **Errors:** `{ "error": "message" }`. Validation errors (400) also include `details: [{ "field": "amount", "message": "..." }]`.

| Status | Meaning |
| --- | --- |
| 400 | Validation failed or invalid JSON |
| 401 | Not signed in, session expired or revoked, or bad credentials |
| 403 | Missing `X-Requested-With` header, or registration disabled |
| 404 | Not found (also returned for other users' records) |
| 409 | Username already taken |
| 413 | Body larger than 50 kB |
| 429 | Rate limit hit, or account locked |
| 500 | Unexpected server error |

## Health

`GET /api/health` → `{ "status": "ok" }`. No authentication. Use it for uptime monitors.

## Auth

| Method | Path | Body | Notes |
| --- | --- | --- | --- |
| POST | `/auth/register` | `{ username, name?, password, inviteCode }` | 201, sets cookie. `inviteCode` is an invitation code, or `SETUP_TOKEN` for the very first account. Username: 3-30 chars of `a-z 0-9 _ .` (lowercased). Password: 8-72 chars with a letter and a number |
| POST | `/auth/login` | `{ username, password }` | Sets cookie. 5 failures lock the account for 15 minutes |
| POST | `/auth/logout` | none | Clears cookie |
| GET | `/auth/me` | none | Current user |
| PUT | `/auth/profile` | `{ name, currency }` | Currency must be one from `/meta` |
| PUT | `/auth/password` | `{ currentPassword, newPassword }` | Signs out all other sessions |
| POST | `/auth/logout-all` | none | Revokes every session, including this one |
| DELETE | `/auth/account` | `{ password }` | Deletes the user and all their data |

User object: `{ id, username, name, currency }`.

## Meta

`GET /meta` → `{ expenseCategories, incomeCategories, investmentTypes, paymentMethods, currencies }`

## Transactions

Transaction object: `{ id, type, amount, category, date, note, paymentMethod }`.

### `GET /transactions`

| Query | Description |
| --- | --- |
| `month` | `YYYY-MM`. Omit for all time |
| `type` | `income` or `expense` |
| `category` | Exact category name |
| `q` | Case-insensitive search in note and category |
| `page`, `limit` | Default 1 and 20. Limit max 100 |

Response: `{ items, total, page, pages, totals: { income, expense } }`. The totals cover the whole filtered set, not only the current page.

### `GET /transactions/export`

Same filters (no paging). Returns up to 50,000 rows as `text/csv` with the columns Date, Type, Category, Amount, Payment Method, Note.

### `POST /transactions` and `PUT /transactions/:id`

```json
{
  "type": "expense",
  "amount": 1200.50,
  "category": "Rent",
  "date": "2025-01-05",
  "note": "January rent",
  "paymentMethod": "upi"
}
```

`category` must belong to the chosen type (see `/meta`). `note` and `paymentMethod` are optional (`paymentMethod` default `upi`). `PUT` replaces all fields. Response: `{ item }`.

### `DELETE /transactions/:id` → `{ ok: true }`

## Investments

Investment object: `{ id, name, type, investedAmount, currentValue, buyDate, notes }`.

`GET /investments` →

```json
{
  "items": [],
  "totals": { "invested": 1000, "current": 1250, "gain": 250, "gainPercent": 25 },
  "allocation": [{ "type": "etf", "invested": 1000, "current": 1250 }]
}
```

`POST /investments` and `PUT /investments/:id` take `{ name, type, investedAmount, currentValue, buyDate, notes? }` and return `{ item }`. `DELETE /investments/:id` → `{ ok: true }`.

## Budgets

| Method | Path | Description |
| --- | --- | --- |
| GET | `/budgets?month=YYYY-MM` | `{ items: [{ id, category, limit, spent, percent }] }`. Month defaults to the current one |
| PUT | `/budgets` | `{ category, limit }`. Creates or updates the budget for an expense category |
| DELETE | `/budgets/:id` | Removes a budget |

## Dashboard

`GET /dashboard?month=YYYY-MM` returns:

```json
{
  "month": "2025-01",
  "income": 5000, "expense": 1200.56, "savings": 3799.44, "savingsRate": 76,
  "expenseByCategory": [{ "category": "Rent", "total": 1200.56, "count": 1 }],
  "incomeByCategory": [],
  "trend": [{ "month": "2024-08", "income": 0, "expense": 0 }],
  "budgets": [],
  "recent": [],
  "allTime": { "income": 5000, "expense": 1200.56, "balance": 3799.44 }
}
```

## Example with curl

```bash
curl -c jar -H 'Content-Type: application/json' -H 'X-Requested-With: XMLHttpRequest' \
  -d '{"username":"demo","password":"Passw0rd1"}' https://YOUR-APP.onrender.com/api/auth/login

curl -b jar 'https://YOUR-APP.onrender.com/api/dashboard?month=2025-01'
```


## Added in this version
All endpoints need the session cookie and the `X-Requested-With: XMLHttpRequest` header on writes. Every record is scoped to the signed-in user.

| Area | Endpoints |
| --- | --- |
| Auth | `GET /auth/status` (public, `{ needsSetup }`), `GET /auth/export` (all your data as JSON) |
| Admin (owner only) | `GET/POST /admin/invites` (`{ label?, expiresInDays?, maxUses? }`, plain `code` returned once), `POST /admin/invites/:id/revoke`, `GET /admin/users`, `POST /admin/users/:id/disable`, `POST /admin/users/:id/enable` |
| Transactions | `GET /transactions` also takes `from` and `to` (YYYY-MM-DD). `POST /transactions/import/preview` and `/import/commit` with `{ csv, skipDuplicates? }` |
| Categories | `GET/POST /categories`, `PUT /categories/:id` (rename, updates records), `DELETE /categories/:id?reassignTo=Name` (409 if in use and no replacement) |
| Recurring | `GET/POST /recurring`, `PUT/DELETE /recurring/:id` |
| Budgets | `GET /budgets?month=`, `PUT /budgets { category, limit, month, carryOver }` (category `*` = overall), `DELETE /budgets/:id?month=` |
| Reports | `GET /reports?year=` |
| Lent money | `GET/POST /loans`, `PUT/DELETE /loans/:id`, `POST /loans/:id/repayments`, `DELETE /loans/:id/repayments/:rid`, `POST /loans/:id/mark-repaid`, `POST /loans/:id/archive` |
| Platforms | `GET/POST /platforms`, `PUT /platforms/:id` (`name`, `archived`), `DELETE /platforms/:id?reassignTo=<id or none>` (409 while investments use it) |
| Investments | Now include `platform`, `quantity`, `purchasePrice`, `fees`. `POST /investments/:id/value { currentValue }` updates the manual valuation |
| Net worth | `GET /networth`, `POST /networth/items`, `PUT/DELETE /networth/items/:id` |
| Dashboard | `GET /dashboard?month=` now also returns `previous`, `budgetRemaining`, `netWorth`, `lent`, `investments` |
