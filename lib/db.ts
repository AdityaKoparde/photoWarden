import { Pool, type QueryResultRow } from 'pg';

const g = globalThis as unknown as {
  __photowardenDb?: { pool?: Pool; schema?: Promise<void> };
};
const cache = (g.__photowardenDb = g.__photowardenDb ?? {});

export function hasDatabase() {
  return Boolean(process.env.DATABASE_URL);
}

export function pool(): Pool {
  if (!hasDatabase()) {
    throw new Error('DATABASE_URL is not set. Add the Neon connection string to the environment.');
  }
  if (!cache.pool) {
    cache.pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      max: Number(process.env.DATABASE_POOL_MAX ?? 5),
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 15_000,
      application_name: 'photowarden',
    });
    cache.pool.on('error', (error) => {
      console.error('[db] idle client error:', error.message);
    });
  }
  return cache.pool;
}

export async function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params: unknown[] = [],
) {
  const result = await pool().query<T>(text, params as never[]);
  return result.rows;
}

const SCHEMA = `
CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider text NOT NULL,
  label text NOT NULL,
  email text,
  priority integer NOT NULL DEFAULT 1,
  added_at timestamptz NOT NULL DEFAULT now(),
  last_scan_at timestamptz,
  tokens_enc text,
  quota_usage bigint,
  quota_limit bigint,
  demo boolean NOT NULL DEFAULT false,
  UNIQUE (provider, label)
);

CREATE TABLE IF NOT EXISTS photos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  file_id text NOT NULL,
  name text NOT NULL,
  folder text NOT NULL,
  mime text,
  size bigint NOT NULL DEFAULT 0,
  width integer NOT NULL DEFAULT 0,
  height integer NOT NULL DEFAULT 0,
  created_at timestamptz,
  modified_at timestamptz,
  phash text NOT NULL,
  content_hash text NOT NULL,
  sharpness real NOT NULL DEFAULT 0,
  thumb text NOT NULL,
  signature real[],
  embedding vector(512),
  ignored boolean NOT NULL DEFAULT false,
  trashed boolean NOT NULL DEFAULT false,
  source_label text,
  inserted_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (account_id, file_id)
);

CREATE INDEX IF NOT EXISTS photos_account_idx ON photos (account_id);
CREATE INDEX IF NOT EXISTS photos_live_idx ON photos (trashed) WHERE trashed = false;
CREATE INDEX IF NOT EXISTS photos_embedding_idx ON photos USING hnsw (embedding vector_cosine_ops);

CREATE TABLE IF NOT EXISTS scan_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'running',
  total integer NOT NULL DEFAULT 0,
  done integer NOT NULL DEFAULT 0,
  added integer NOT NULL DEFAULT 0,
  skipped integer NOT NULL DEFAULT 0,
  failed integer NOT NULL DEFAULT 0,
  error text,
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz
);
CREATE INDEX IF NOT EXISTS scan_jobs_account_idx ON scan_jobs (account_id, started_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS scan_jobs_one_running ON scan_jobs (account_id) WHERE status = 'running';

CREATE TABLE IF NOT EXISTS photo_actions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id uuid NOT NULL,
  photo_id uuid NOT NULL,
  account_id uuid NOT NULL,
  file_id text NOT NULL,
  name text NOT NULL,
  account_label text NOT NULL,
  action text NOT NULL,
  undone boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS photo_actions_batch_idx ON photo_actions (batch_id, created_at DESC);

UPDATE scan_jobs
SET status = 'error',
    error = 'The server restarted before this scan finished. Start the scan again.',
    finished_at = now()
WHERE status = 'running';
`;

export function ensureSchema(): Promise<void> {
  cache.schema ??= (async () => {
    const client = await pool().connect();
    try {
      await client.query(SCHEMA);
    } finally {
      client.release();
    }
  })().catch((error) => {
    cache.schema = undefined;
    throw error;
  });
  return cache.schema;
}
