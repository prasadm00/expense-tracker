# Deploy Steps (Simple Guide)

Result: the app runs free on Render, with data in MongoDB Atlas.
Render runs one service. Express serves both the API and the React build.

You need accounts on: GitHub, MongoDB Atlas, Render.

## Step 1. Create the database (MongoDB Atlas)

1. Sign up at https://www.mongodb.com/atlas and create a free **M0** cluster.
2. **Database Access** > Add Database User. Choose a username and a strong password. Save both.
3. **Network Access** > Add IP Address > `0.0.0.0/0` (Render free has no fixed IP).
4. **Database** > Connect > Drivers. Copy the connection string and:
   - replace `<username>` and `<password>` with yours
   - add the database name `expense-tracker` before the `?`

   Example:
   ```
   mongodb+srv://USER:PASS@cluster0.xxxx.mongodb.net/expense-tracker?retryWrites=true&w=majority
   ```
   If the password has special characters (`@ : / ?`), URL-encode them.

## Step 2. Push the main branch to GitHub

Commit your changes on `main` and push it. GitHub currently has only `dev`, so the first push creates `main` there.
```bash
git checkout main
git add .
git commit -m "Prepare for deploy"
git push -u origin main
```
The remote is `github.com/prasadm00/expense-tracker`.

## Step 3. Create the Render service

1. Sign in at https://render.com with GitHub.
2. **New** > **Blueprint** > select the `expense-tracker` repo. Set **Branch** to `main`. Render reads `render.yaml`.
3. When asked, paste the Atlas string into `MONGODB_URI`.
4. Click **Apply**. The first build takes a few minutes.

Render sets these automatically from `render.yaml`:

| Variable | Value |
| --- | --- |
| `NODE_ENV` | `production` |
| `NODE_VERSION` | `22` |
| `JWT_SECRET` | generated |
| `SETUP_TOKEN` | generated |
| `ALLOW_REGISTRATION` | `true` |
| `MONGODB_URI` | the value you enter |

## Step 4. Create the owner account

1. In Render, open the service > **Environment** and copy `SETUP_TOKEN`.
2. Open `https://<your-service-name>.onrender.com`.
3. Sign up. Paste the `SETUP_TOKEN` into the token field. This first account becomes the owner.
4. For other people, go to **More > Invites and users** and create invitation codes.

## Step 5. Check it works

- Open `https://<your-service-name>.onrender.com/api/health`. It should return OK.
- Log in, add a transaction, refresh the page. The transaction should remain.

## Step 6. Optional: avoid the sleep delay

Render free sleeps after 15 minutes idle, and the next request takes 30-50 seconds.
Create a free monitor at https://uptimerobot.com that requests
`https://<your-service-name>.onrender.com/api/health` every 5 minutes.

## Updating the app later

Push to `main`. Render redeploys automatically:
```bash
git checkout main
git add . && git commit -m "Update" && git push origin main
```
To ship work from `dev`, merge it first: `git checkout main && git merge dev && git push origin main`.

## Troubleshooting

| Problem | Fix |
| --- | --- |
| Build fails | Check Render logs. Node must be 20 or newer. |
| App crashes on start | `MONGODB_URI` is wrong, or Atlas Network Access does not allow `0.0.0.0/0`. |
| "JWT_SECRET" error | It must be at least 32 characters. Let Render generate it. |
| Cannot create the owner account | Use the exact `SETUP_TOKEN` from Render > Environment. |
| First load is slow | Free tier waking up. See Step 6. |

## Backups

Atlas M0 has no automatic backups. Export periodically:
```bash
mongodump --uri "$MONGODB_URI"
```
More detail: [DEPLOYMENT.md](DEPLOYMENT.md).
