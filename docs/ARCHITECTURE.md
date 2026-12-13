# Architecture

## Overview

```
Browser (React SPA)
   │  HTTPS, same origin, cookie session
   ▼
Express server (Node.js)  ── serves /api/*  and the built React files
   │  Mongoose
   ▼
MongoDB (Atlas M0)
```

In production a single Node process serves both the API (`/api/*`) and the compiled React app (`client/dist`). Every other path returns `index.html`, so client-side routes such as `/transactions` work on refresh. Because both live on one origin, no CORS is needed, and the session cookie can be `SameSite=Strict`.

In development, Vite runs on port 5173 and proxies `/api` to the Express server on port 4000.

## Repository layout

```
.
├── package.json          Root scripts (build, start, test) used by Render
├── render.yaml           Render blueprint (free web service)
├── client/               React front end (Vite)
│   └── src/
│       ├── main.jsx          Entry point, router and auth provider
│       ├── App.jsx           Layout, navigation, route table, theme toggle
│       ├── api.js            fetch wrapper (cookie, CSRF header, error mapping)
│       ├── auth.jsx          Auth context: user, meta lists, login/register/logout
│       ├── format.js         Currency, month and label helpers
│       ├── styles.css        All styles, light/dark via CSS variables
│       ├── components/ui.jsx Modal, MonthPicker, Stat, Progress, Empty, ErrorMsg
│       └── pages/            Login, Dashboard, Transactions, Investments, Budgets, Settings
└── server/
    ├── src/
    │   ├── index.js          Startup, DB connection, graceful shutdown
    │   ├── app.js            Express app: middleware, routes, static files
    │   ├── config.js         Environment variables and validation
    │   ├── constants.js      Categories, payment methods, investment types, currencies
    │   ├── db.js             Mongoose connection
    │   ├── models/           User, Transaction, Investment, Budget
    │   ├── middleware/       auth (session, CSRF header), validate (Zod), error handling
    │   ├── routes/           auth, transactions, investments, budgets, dashboard
    │   └── utils/            summary.js (aggregations), dates.js
    └── test/                 API tests (node:test, supertest, in-memory MongoDB)
```

## Data model

All collections reference the owner through a `user` field. Every query includes it.

**User**: `username` (unique, lowercase), `name`, `passwordHash` (never returned), `currency`, `tokenVersion` (increment to revoke sessions), `failedLogins`, `lockUntil`.

**Transaction**: `user`, `type` (`income` | `expense`), `amount`, `category`, `date`, `note`, `paymentMethod`. Indexes: `{user, date}` and `{user, type, category}`.

**Investment**: `user`, `name`, `type`, `investedAmount`, `currentValue`, `buyDate`, `notes`. You update `currentValue` by hand; there is no live price feed.

**Budget**: `user`, `category`, `limit`. Unique per `{user, category}`, so setting a budget for an existing category updates it.

Amounts are stored as numbers rounded to 2 decimals. Dates are stored as UTC midnight and shown as `YYYY-MM-DD`, so a transaction never shifts to a different day across time zones.

## Request flow

1. The request passes through Helmet, compression, logging, JSON parsing (50 kB limit) and cookie parsing.
2. `/api` applies the global rate limiter, then `requireXhrHeader` (rejects non-GET requests without `X-Requested-With: XMLHttpRequest`).
3. Protected routes run `requireAuth`: verify the JWT from the `et_session` cookie (HS256 only), load the user, and compare `tokenVersion`.
4. `validate(schema)` parses the body or query with Zod and replaces it with the cleaned result. Unknown fields are rejected.
5. The handler runs. Errors reach the central error handler, which returns a JSON error and hides internal details on 500s.

## Dashboard calculations

`utils/summary.js` runs these aggregations in parallel for the selected month:

- income and expense totals by category
- 6-month income/expense trend, ending at the selected month (missing months are zero-filled)
- all-time income and expense (cash balance = income − expense)
- 6 most recent transactions
- budget status: spent in that month per budgeted category

The front end adds the investments' current value to the cash balance to show net worth.

## Design decisions

| Decision | Reason |
| --- | --- |
| One deployable service | One free host, same-origin cookies, no CORS configuration |
| Cookie session instead of a token in `localStorage` | JavaScript (and any injected script) cannot read the cookie |
| Server-side `tokenVersion` | Lets a password change or "sign out everywhere" revoke stateless JWTs |
| `bcryptjs` | Pure JavaScript, builds on any free host without native compilation |
| Category lists served from `/api/meta` | The server is the single source of truth for validation and the UI |
| Express 4 | Stable ecosystem; async errors are handled by an `asyncHandler` wrapper |

## Added collections (invite-only release)
`Invite` (hashed codes), `Category` (custom categories), `Recurring` (rules; generated transactions carry `recurring` and are unique per rule and date), `Loan` (repayments embedded; balance and status are derived, never stored), `Platform` (user-named investment platforms), `NetWorthItem` (other assets and liabilities). `Budget` rows are now per category and month and apply from that month onward. `Investment` gained `platform`, `quantity`, `purchasePrice`, `fees`, `valueUpdatedAt` and a capped `valuations` history. `User` gained `role` and `disabled`.

Calculation helpers live in `server/src/utils` (`money.js` integer paise, `budget.js`, `loans.js`, `networth.js`, `investments.js`). Net worth = manual assets + investment values + outstanding loans - liabilities.
