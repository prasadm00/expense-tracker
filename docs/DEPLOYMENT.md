# Deployment and operations

## Environment variables

| Variable | Required | Description |
| --- | --- | --- |
| `NODE_ENV` | yes (prod) | `production` enables Secure cookies, HSTS and combined logs |
| `MONGODB_URI` | yes | MongoDB connection string |
| `JWT_SECRET` | yes (prod) | At least 32 random characters. Changing it signs everyone out |
| `PORT` | no | Default 4000. Render sets it |
| `SETUP_TOKEN` | yes (prod, first run) | Required to create the first owner account when `NODE_ENV=production`. Without it the setup form refuses. Not needed once an owner exists |
| `ALLOW_REGISTRATION` | no | Emergency switch. `false` blocks all sign-ups even with a valid invitation code. Default `true` |

Generate a secret:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

The server exits at startup if `MONGODB_URI` or a valid `JWT_SECRET` is missing in production.

## Free hosting setup

### 1. MongoDB Atlas (database)

1. Sign up at mongodb.com/atlas and create a free **M0** cluster.
2. **Database Access:** create a user with a strong password.
3. **Network Access:** add `0.0.0.0/0`. Render's free tier has no fixed IP address. Access is protected by the database user's password and TLS.
4. **Connect > Drivers:** copy the `mongodb+srv://...` string. Add the database name before the `?`, for example `.../expense-tracker?retryWrites=true&w=majority`.

Special characters in the password must be URL-encoded.

### 2. Render (app)

1. Push the repository to GitHub.
2. In Render: **New > Blueprint**, pick the repo. `render.yaml` defines the service.
3. Enter `MONGODB_URI` when prompted. `JWT_SECRET` is generated.
4. Wait for the first build. The app is at `https://<service-name>.onrender.com`.

Without the blueprint, create a **Web Service** manually with:

- Build command: `npm run build`
- Start command: `npm start`
- Health check path: `/api/health`
- The environment variables above

### 3. Keep it awake (optional)

Render free web services sleep after 15 minutes without requests, and the next request takes roughly 30-50 seconds. Create a free [UptimeRobot](https://uptimerobot.com) HTTP monitor for `https://<service-name>.onrender.com/api/health` with a 5-minute interval.

### 4. Create the owner and invite others

1. Open the app and fill in the sign-up form on the first visit. Enter the `SETUP_TOKEN` value in the token field. This first account is the owner.
2. Go to **More > Invites and users**, create a code, copy it (it is shown once) and send it to the person. They enter it once on the sign-up form. It is not needed to sign in later.
3. Codes expire (1-90 days, default 7), are single-use by default, and can be revoked. You can disable a user, which signs them out at once.
4. If you upgraded an older install that had accounts, the earliest account was made the owner automatically on the first start. Existing data and budgets are migrated in place (see below).

## Local development

```bash
npm run install:all
cp server/.env.example server/.env      # fill in values
npm run dev:server                      # API on :4000, restarts on change
npm run dev:client                      # UI on :5173, proxies /api
```

Local MongoDB: `mongodb://127.0.0.1:27017/expense-tracker`. In development the cookie is not `Secure`, so it works over plain `http://localhost`.

To test the production build locally, run `npm run build`, then start with `NODE_ENV=production` over HTTPS. A `Secure` cookie is not sent over plain HTTP, even on localhost in some browsers.

## Testing

```bash
npm test
```

Runs the API tests against an in-memory MongoDB (about 85 MB is downloaded on first run). They cover validation, login lockout, NoSQL-injection rejection, CRUD, summary math, CSV injection, cross-user isolation and session revocation.

## Updating

Push to the connected branch. Render rebuilds and restarts automatically. There are no database migrations; Mongoose creates collections and indexes on startup.

## Upgrading from the previous version
`runMigrations()` runs on every start and is safe to repeat. It (1) drops the old one-budget-per-category index, (2) tags old budgets with the start month `0000-00` so they apply to every month until you set a new limit, and (3) makes the earliest account the owner if no owner exists. Take a `mongodump` first anyway (see Backups).

## Backups

Atlas M0 has no automated backups.

```bash
mongodump --uri "$MONGODB_URI" --out backup-$(date +%F)
mongorestore --uri "$MONGODB_URI" backup-YYYY-MM-DD
```

Run this monthly, or use the CSV export for transactions.

## Troubleshooting

| Symptom | Cause and fix |
| --- | --- |
| First page load takes 30-50 s | Render free instance was asleep. Use the uptime monitor |
| Deploy fails: `Invalid configuration` | `MONGODB_URI` or `JWT_SECRET` missing or shorter than 32 characters |
| `MongooseServerSelectionError` | Atlas Network Access does not allow Render, or the password in the URI is not URL-encoded |
| Login works locally but not after `npm run build` on http | Production cookies are `Secure` and need HTTPS |
| "Too many attempts" | Auth rate limit (20 per 15 min per IP). Wait, or restart the server to reset |
| "Account temporarily locked" | 5 wrong passwords. Wait 15 minutes |
| Signed out on all devices after a deploy | `JWT_SECRET` changed |

## Hosting limits change
Free-tier limits, sleep behaviour and backup rules are set by Render and MongoDB Atlas and can change. Check their current documentation before relying on them. Nothing here promises that free hosting or storage stays free.

## Limits to know about

- Atlas M0: 512 MB storage.
- Render free: 750 instance hours per month (enough for one always-on service), shared CPU, sleeps when idle.
- Rate limits are held in memory, so they reset on restart and are per instance. This is fine for one free instance.
