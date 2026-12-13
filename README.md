# PhotoWarden

A self-hosted, single-user photo management and deduplication web application built with **Next.js 14**, **PostgreSQL (Neon)**, and **Google OAuth**. PhotoWarden indexes your photo library, detects duplicate images, generates embeddings for semantic search, and lets you safely review, clean up, or undo actions.

---

## Features

* **Google Account Integration:** Connect your Google account via OAuth 2.0 with encrypted token storage (`TOKEN_KEY`).
* **Smart Duplicate Detection:** Scan your library to identify duplicate photos, take bulk cleanup actions, and undo changes if needed.
* **Semantic Search & Embeddings:** Generate vector embeddings (`/api/embed`) to search through your indexed photos (`/api/search`).
* **Photo Upload & Thumbnails:** Upload images directly and serve fast, on-demand thumbnails (`/api/thumb/[id]`).
* **Single-User Gate:** Protected by a lightweight password gate (`APP_PASSWORD`) so your photo index stays private.
* **Activity History & Reporting:** Track scan history, review reports, and reset index states cleanly.

---

## Tech Stack

* **Framework:** [Next.js 14](https://nextjs.org) (App Router)
* **Database:** [Neon](https://neon.tech) (Serverless PostgreSQL)
* **Authentication:** Google OAuth 2.0 + Custom Session Gate
* **Deployment:** [Render](https://render.com)

---

## Getting Started

### Prerequisites

* **Node.js** `>= 20.0.0`
* A **Neon** PostgreSQL database URL
* A **Google Cloud** project with OAuth 2.0 credentials configured

### 1. Clone the repository

```bash
git clone https://github.com
cd photoWarden
```

### 2. Install dependencies

```bash
npm install
```

### 3. Configure environment variables

Create a `.env.local` file in the root directory and add the required keys:

```env
# Database
DATABASE_URL=postgresql://<user>:<password>@<neon-host>/<dbname>?sslmode=require

# Security Secrets
TOKEN_KEY=<64-character-hex-string>
APP_PASSWORD=<your-chosen-admin-password>

# Google OAuth 2.0
GOOGLE_CLIENT_ID=<your-google-client-id>
GOOGLE_CLIENT_SECRET=<your-google-client-secret>
GOOGLE_REDIRECT_URI=http://localhost:3000/api/auth/google/callback
```

#### Generating Secret Keys
Run the following commands in your terminal to generate `TOKEN_KEY` and `APP_PASSWORD`:

```bash
# Generate TOKEN_KEY (64 hex characters)
openssl rand -hex 32

# Generate APP_PASSWORD
openssl rand -base64 24
```

### 4. Configure Google Cloud OAuth

In your [Google Cloud Console](https://google.com), add the following to your **OAuth 2.0 Client ID**:

* **Authorised JavaScript origins:**
  * `http://localhost:3000`
  * `https://<your-production-domain>.onrender.com`
* **Authorised redirect URIs:**
  * `http://localhost:3000/api/auth/google/callback`
  * `https://<your-production-domain>about:sanitized`

### 5. Run the development server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser to log in and start indexing.

---

## Deployment (Render)

1. Create a new **Web Service** on [Render](https://render.com) connected to this repository.
2. Set the **Build Command** to `npm install && npm run build`.
3. Set the **Start Command** to `npm run start`.
4. Add all environment variables from Step 3 into Render's **Environment** tab (updating `GOOGLE_REDIRECT_URI` to your live `.onrender.com` callback URL).
5. *(Optional)* If your `start` script specifies `-p 3000`, add `PORT=3000` to your Render environment variables.

---

## Project Structure

```text
src/app/
├── api/
│   ├── accounts/          # Connected Google account management
│   ├── auth/google/       # OAuth initiation & callback handlers
│   ├── duplicates/        # Duplicate detection & action endpoints
│   ├── embed/             # Vector embedding generation
│   ├── health/            # Service health check
│   ├── history/           # Action & scan history logs
│   ├── login/ & logout/   # Single-user gate authentication
│   ├── photos/            # Photo metadata & indexing
│   ├── report/            # Summary & storage reports
│   ├── reset/             # Index reset controls
│   ├── scan/              # Library scanning trigger
│   ├── search/            # Photo search endpoint
│   ├── state/             # Current app & scan state
│   ├── thumb/[id]/        # Dynamic thumbnail delivery
│   ├── undo/              # Revert duplicate actions
│   └── upload/            # Direct photo upload handler
├── login/                 # Gate login UI
└── page.tsx               # Main dashboard
```

---

## License

This project is open source and available under the [MIT License](LICENSE).
