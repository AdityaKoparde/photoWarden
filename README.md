# PhotoWarden

One searchable index for all your photo accounts. Describe a photo and PhotoWarden tells you which account holds it, in which folder, under which file name. It also groups duplicate copies and recommends the weakest copy for removal.

**Ready to deploy?** Follow [SETUP.md](SETUP.md). It lists only the steps that need you: database string, token key, password, public URL, host and backups.

## What it does

- **Find a photo by description.** A CLIP image model turns every photo into a 512-number vector. Postgres with pgvector ranks all photos against your words. Results show the account, folder, saved file name, size and date.
- **Find duplicate copies.** Every photo gets a perceptual fingerprint (difference hash), a 12x12 layout signature, sharpness and compression scores. Near copies group together even after resize or recompression.
- **Recommend what to delete.** The strongest copy is kept. The rest are ranked with reasons: lower resolution, softer focus, more compression, older date, lower account rank.
- **Stay safe.** Test mode is on by default. Real deletion moves Google Drive files to the trash, where they stay recoverable for 30 days. Nothing is deleted without a confirmation.
- **Undo a cleanup.** Every real cleanup is written to the database. **Undo last cleanup** on the Duplicates page restores the files and the index rows.
- **Report.** Download a CSV of every indexed photo, its location and its duplicate status.

## How it works

| Part | Detail |
| --- | --- |
| Framework | Next.js 14 (App Router), React 18, plain CSS design tokens |
| Database | Neon Postgres 16 with `pgvector` (HNSW cosine index) |
| Image work | `sharp` for thumbnails, fingerprints, layout signature, sharpness |
| Duplicate grouping | 64-bit difference hash plus signature correlation, grouped with union-find, checked against aspect ratio |
| Image search | `@huggingface/transformers` with `Xenova/clip-vit-base-patch32`, quantized, runs on the server CPU. Vectors are stored and searched in Postgres. |
| Secrets | Google refresh tokens are encrypted with AES-256-GCM before they reach the database |
| Scans | Scan jobs live in Postgres, one running job per account. A repeated scan skips files that did not change (Drive `md5Checksum` or modified time). A job left running by a restart is marked as an error. |
| Accounts | Google Drive OAuth (read and trash), local uploads, sample library |

## Requirements

- Node.js 20 or newer (Node 22 recommended)
- A Neon Postgres database (free tier is enough to try it)
- About 1 GB free RAM for image indexing
- A disk that keeps `data/` between restarts (thumbnails and uploads)
- Internet access on the first search, to download the model (about 90 MB)

## Set up Neon

1. Create a project at [neon.tech](https://neon.tech). The free plan is fine.
2. Open **Dashboard → Connect** and copy the **pooled** connection string. It contains `-pooler` in the host.
3. Add `?sslmode=verify-full` to the end of the string.
4. Put it in `.env.local` as `DATABASE_URL`.
5. Generate a token key and put it in `.env.local` as `TOKEN_KEY`:

   ```bash
   openssl rand -hex 32
   ```

6. Start the app. On the first request it creates the `vector` extension, four tables and the indexes by itself. No SQL to paste.

The app uses one connection pool per server process (5 connections by default). Keep the pooled host in `DATABASE_URL` so Neon can share connections.

If `TOKEN_KEY` changes, saved Google tokens cannot be decrypted. Reconnect the accounts.

## Run locally

```bash
npm install
cp .env.example .env.local     # fill in DATABASE_URL and TOKEN_KEY
npm run dev                    # http://localhost:3000
```

Open the app, go to **Accounts**, and press **Add sample library** to try it without connecting anything.

Production build:

```bash
npm run build
npm start
```

## Environment variables

| Name | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | Yes | Neon pooled connection string, ending in `?sslmode=verify-full`. |
| `TOKEN_KEY` | Yes | 64 hex characters. Encrypts Google refresh tokens in the database. |
| `APP_URL` | On a server | Public base URL, e.g. `https://photos.example.com`. Used for OAuth redirects and cookie flags. |
| `APP_PASSWORD` | Recommended | Turns on the single-user password gate. Without it, anyone with the URL can read your library. |
| `GOOGLE_CLIENT_ID` | For Drive | OAuth client id. |
| `GOOGLE_CLIENT_SECRET` | For Drive | OAuth client secret. |
| `HF_CACHE_DIR` | In containers | Folder for the AI model cache. Point it at a persistent volume. |
| `APP_PASSWORD` | Yes on a public host | Sign-in gate. `/api/health` stays open. |
| `DATABASE_POOL_MAX` | No | Connections per process. Default 5. |

## Connect Google Drive

1. In [Google Cloud Console](https://console.cloud.google.com/apis/credentials), create a project and enable **Google Drive API**.
2. Create an OAuth client of type **Web application**.
3. Add this allowed redirect URI, replacing the host with your own:
   `https://your-domain/api/auth/google/callback`
4. Put the client id and secret in the server environment. Restart.
5. Open **Accounts**, press **Connect**, choose the Google account, then press **Scan**.

Add one account at a time. Repeat for each Google account you own.

## Password gate

Set `APP_PASSWORD` to any long random string. Every page and API route then requires a sign-in, and the browser holds an HMAC session cookie for 30 days. Sign-in tries are rate limited.

This gate is for a single user. It does not create separate libraries per person. Do not share the password. The schema has no `user_id` column: run one deployment per person. A half-built login would be worse than the gate, so multi-user accounts are a planned change, not a hidden feature.

## Deploy with Docker (recommended)

```bash
docker build -t photowarden .
docker run -d --name photowarden \
  -p 3000:3000 \
  -e DATABASE_URL='postgresql://...-pooler.../photowarden?sslmode=verify-full' \
  -e TOKEN_KEY='your-64-hex-key' \
  -e APP_URL=https://photos.example.com \
  -e APP_PASSWORD='a-long-random-password' \
  -e GOOGLE_CLIENT_ID=... \
  -e GOOGLE_CLIENT_SECRET=... \
  -v photowarden-data:/app/data \
  photowarden
```

Put a TLS proxy (Caddy, nginx, or your platform's load balancer) in front of port 3000. Cookies are marked `secure` when the request is HTTPS.

## Deploy without Docker

Any host that keeps a Node process alive works (a small VM, Railway, Render, Fly.io, a home server):

1. Copy the project to the server.
2. Run `npm ci && npm run build`.
3. Start with `npm start` behind a process manager such as systemd or pm2.
4. Keep `data/` on a volume and back it up.

**Not suitable for Vercel or other serverless hosts.** A scan runs in the background for longer than a serverless request allows, and thumbnails live on local disk. Neon itself is fully managed and needs no maintenance.

## Where data lives

```text
Neon Postgres
  accounts        one row per connected account, tokens encrypted
  photos          index rows: account, folder, name, hashes, signature, vector
  scan_jobs       background scan progress, so the UI can resume after a reload
  photo_actions   undo log for real cleanups

Local disk
  data/thumbs/*.webp      thumbnails served to the browser
  data/uploads/*          photos added through the upload form
  data/model-cache/       AI model files when HF_CACHE_DIR points here
```

### Backup and restore

```bash
# database
pg_dump "$DATABASE_URL" --no-owner --format=custom -f photowarden.dump
pg_restore --no-owner -d "$DATABASE_URL" photowarden.dump

# thumbnails and uploads
tar czf photowarden-data.tgz data/thumbs data/uploads
```

Back up both parts. The database alone has no pixels; `data/` alone has no index. Neon also keeps point-in-time history on paid plans.

### Reset

Use **Clear the local index** in the app, or `curl -X POST http://localhost:3000/api/reset`. This removes the rows from the database and the thumbnails from disk.

## Health check

`GET /api/health` returns `200` when the database answers, `503` when it does not. It stays open when `APP_PASSWORD` is set, so a platform can check it. It reports only `up` or `down`.

## Limits

- **Google Photos** does not allow full-library reading by third-party apps. Use Google Drive for cloud libraries.
- **iCloud, OneDrive, Dropbox** are not connected yet.
- A web app cannot list other apps or accounts on your phone. You connect each account once.
- Scans read full image files to fingerprint them. Large libraries take time and bandwidth. A second scan only reads new or changed files.
- Image search quality depends on the CLIP model. It matches scenes and subjects, not text inside photos.
- Undo restores what the app moved. Google keeps its own trash for 30 days; after that a file is gone.
- Run one app instance. A scan runs inside that process, and a new instance marks its running job as stopped. Add more instances only after moving scans to a job queue.

## Scripts

```bash
npm run dev        # development server on port 3000
npm run build      # production build
npm start          # production server on port 3000
npm run typecheck  # TypeScript check
npm test           # unit tests for hashing, duplicates, auth, token encryption
```

CI (`.github/workflows/ci.yml`) runs typecheck, tests and a production build on every push.

## Project layout

```text
app/                 pages and API routes
  api/               accounts, scan, search, duplicates, undo, upload, report, auth, health
components/          client screens (Library, Duplicates, Accounts, dialog)
lib/                 image analysis, duplicates, search, Google Drive, Postgres store, secrets
tests/               node:test unit tests
demo-assets/source/  six sample photos used by the sample library
data/                thumbnails and uploads (not in git)
```

## Sample data

The sample library creates three sample accounts (`alex.personal@example.com`, `alex.work@example.com`, `Old phone backup`) from six generated photos with real folder names and duplicate variants. The photos are synthetic and free to use inside this project.
