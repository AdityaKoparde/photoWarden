# Launch setup

This is the short list of things only you can do. The code is ready. Each step says what to do and how to check it.

The app needs two things to run:

1. A Neon Postgres database (already created for this project).
2. A Node host that stays on all the time (a container or a small server).

Do not use Vercel or another serverless host. Scans run longer than one request.

---

## Step 1. Get the database connection string

1. Open your Neon project at [console.neon.tech](https://console.neon.tech).
2. Press **Connect**.
3. Choose the **pooled** connection string (the host contains `-pooler`).
4. Copy it. It looks like:

   ```text
   postgresql://user:password@ep-xxx-pooler.region.aws.neon.tech/photowarden?sslmode=verify-full
   ```

5. Keep `?sslmode=verify-full` at the end.

Check it from your computer:

```bash
psql "PASTE_THE_STRING_HERE" -c "select count(*) from photos;"
```

The app created the tables already. If the table is missing, the app was never started with this string.

---

## Step 2. Make a token key

The app encrypts Google tokens with this key. Make one key and keep it.

```bash
openssl rand -hex 32
```

Copy the 64 characters into `TOKEN_KEY`.

Do not change this key after you connect a Google account. If you do, connect the accounts again.

If you do not plan to connect Google Drive, the key is still required. The app refuses to save a token without it.

---

## Step 3. Choose an app password

```bash
openssl rand -base64 24
```

Put the result in `APP_PASSWORD`. Without it, anyone who finds the URL can read your photo index.

The gate is for one person. Do not share the password.

---

## Step 4. Set the public URL

Set `APP_URL` to the address users will open, for example:

```text
https://photos.example.com
```

Use `https`. Google sign-in redirects back to this exact address.

---

## Step 5. Deploy

### Option A: Docker (any server)

```bash
docker build -t photowarden .

docker run -d --name photowarden \
  --restart unless-stopped \
  -p 3000:3000 \
  -e DATABASE_URL='PASTE_NEON_POOLED_STRING' \
  -e TOKEN_KEY='PASTE_TOKEN_KEY' \
  -e APP_URL='https://photos.example.com' \
  -e APP_PASSWORD='PASTE_APP_PASSWORD' \
  -v photowarden-data:/app/data \
  photowarden
```

`photowarden-data` keeps the thumbnails and uploads. Keep this volume between restarts.

Put a TLS proxy in front of port 3000 (Caddy, nginx, or your host's load balancer).

### Option B: Render, Railway, Fly.io, or a VPS

1. Push this folder to a GitHub repository. The zip has no secrets.
2. Create a web service from the repository.
3. Build command: `npm ci && npm run build`
4. Start command: `npm start`
5. Add the four environment variables from steps 1 to 4.
6. Add a persistent disk mounted at `/app/data` (or `data` in the app folder).
7. Health check path: `/api/health`

The health path works without the password, so the platform can check it.

---

## Step 6. Check the first run

1. Open `https://your-domain/api/health`. You should see:

   ```json
   { "ok": true, "database": "up", "imageSearch": "idle" }
   ```

   `idle` means the AI model is not loaded yet. It loads on the first search.

2. Open the app. Sign in with `APP_PASSWORD`.
3. Go to **Accounts** and press **Add sample library**. You should see 12 photos, 4 duplicate groups.
4. Search `a cat on a sofa`. The cat photo should come first.
5. Press **Undo last cleanup** if you test a real cleanup. The files come back.

If step 3 fails, the database string is wrong or the password in the string is expired.

---

## Step 7. Connect Google Drive (optional)

Do this only if you want your real photos.

1. Open [Google Cloud Console → Credentials](https://console.cloud.google.com/apis/credentials).
2. Create a project, then enable **Google Drive API**.
3. Create an OAuth client of type **Web application**.
4. Add this redirect URI (use your own domain):

   ```text
   https://your-domain/api/auth/google/callback
   ```

5. Add `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` to the server and restart.
6. In the app: **Accounts → Connect**. Choose the Google account and allow access.
7. Press **Scan**. The first scan reads every image. Later scans read only new or changed files.

Google shows a warning that the app is unverified. Press **Advanced → Go to (app name)** to continue. This is normal for a personal OAuth app.

To connect a second Google account, repeat step 6. The app keeps them apart.

---

## Step 8. Backups

Run this from a machine that has `pg_dump`:

```bash
pg_dump "PASTE_NEON_POOLED_STRING" --no-owner --format=custom -f photowarden.dump
tar czf photowarden-data.tgz data/thumbs data/uploads
```

Keep both files. The database holds the index and the encrypted tokens. The volume holds the images you see.

Restore:

```bash
pg_restore --no-owner -d "PASTE_NEON_POOLED_STRING" photowarden.dump
tar xzf photowarden-data.tgz
```

---

## Step 9. Before you call it live

- [ ] `APP_PASSWORD` is set and long.
- [ ] `APP_URL` is the real `https://` address.
- [ ] `TOKEN_KEY` is saved somewhere safe.
- [ ] `/api/health` returns `200` from the public internet.
- [ ] The app opens with TLS (a padlock in the browser).
- [ ] Sample library, search, duplicate report and undo all work once.
- [ ] A backup of the database and the `data` volume exists.
- [ ] Google Drive is connected and one scan finished, if you use it.

---

## Common problems

| Symptom | Cause | Fix |
| --- | --- | --- |
| `DATABASE_URL is not set` | Environment variable missing | Add it and restart |
| `password authentication failed` | Wrong or rotated Neon password | Copy the connection string again |
| Health returns `503` | Database unreachable or asleep | Open the Neon console, check the project |
| Search returns file-name matches only | AI model not loaded yet | Wait for the first search, or press **Build image index** |
| Google says `redirect_uri_mismatch` | `APP_URL` and the Google console URL differ | Make them identical, `https` included |
| Account shows **Reconnect** | Token key changed or access was revoked | Connect the account again |
| Scan stops with "server restarted" | The host restarted during the scan | Press **Scan** again; finished files are skipped |
| Thumbnails are broken after a move | `data/` volume not mounted | Mount the same volume at `/app/data` |
