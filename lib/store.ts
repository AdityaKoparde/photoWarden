import crypto from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { ensureSchema, query } from './db';
import { decryptSecret, encryptSecret } from './secrets';
import type { Account, Photo, Provider } from './types';

const DATA_DIR = path.join(process.cwd(), 'data');
export const THUMB_DIR = path.join(DATA_DIR, 'thumbs');
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');

/** Photo columns for reads. The 512-float vector is never loaded, only its presence. */
export const PHOTO_COLUMNS = `p.id, p.account_id, p.file_id, p.name, p.folder, p.mime, p.size,
  p.width, p.height, p.created_at, p.modified_at, p.phash, p.content_hash, p.sharpness,
  p.thumb, p.signature, p.ignored, p.trashed, p.source_label,
  (p.embedding IS NOT NULL) AS has_embedding`;

type AccountRow = {
  id: string;
  provider: string;
  label: string;
  email: string | null;
  priority: number;
  added_at: Date;
  last_scan_at: Date | null;
  tokens_enc: string | null;
  quota_usage: string | null;
  quota_limit: string | null;
  demo: boolean;
};

export type PhotoRow = {
  id: string;
  account_id: string;
  file_id: string;
  name: string;
  folder: string;
  mime: string | null;
  size: string;
  width: number;
  height: number;
  created_at: Date | null;
  modified_at: Date | null;
  phash: string;
  content_hash: string;
  sharpness: number;
  thumb: string;
  signature: number[] | null;
  ignored: boolean;
  trashed: boolean;
  source_label: string | null;
  has_embedding: boolean;
};

async function ready() {
  await fs.mkdir(THUMB_DIR, { recursive: true });
  await fs.mkdir(UPLOAD_DIR, { recursive: true });
  await ensureSchema();
}

function toIso(value: Date | null | undefined) {
  return value ? new Date(value).toISOString() : undefined;
}

function mapAccount(row: AccountRow): Account {
  let tokens: Account['tokens'];
  if (row.tokens_enc) {
    const raw = decryptSecret(row.tokens_enc);
    if (raw) {
      try {
        tokens = JSON.parse(raw) as Account['tokens'];
      } catch {
        tokens = undefined;
      }
    }
  }
  return {
    id: row.id,
    provider: row.provider as Provider,
    label: row.label,
    email: row.email ?? undefined,
    priority: Number(row.priority),
    addedAt: toIso(row.added_at) ?? new Date().toISOString(),
    lastScanAt: toIso(row.last_scan_at),
    tokens,
    quota:
      row.quota_limit && row.quota_usage !== null
        ? { usage: Number(row.quota_usage), limit: Number(row.quota_limit) }
        : undefined,
    demo: row.demo,
  };
}

export function mapPhoto(row: PhotoRow): Photo {
  return {
    id: row.id,
    accountId: row.account_id,
    fileId: row.file_id,
    name: row.name,
    folder: row.folder,
    mime: row.mime ?? 'image/jpeg',
    size: Number(row.size),
    width: row.width,
    height: row.height,
    createdAt: toIso(row.created_at),
    modifiedAt: toIso(row.modified_at),
    pHash: row.phash,
    contentHash: row.content_hash,
    sharpness: Number(row.sharpness),
    thumb: row.thumb,
    signature: row.signature ?? null,
    hasVector: row.has_embedding,
    ignored: row.ignored,
    trashed: row.trashed,
    sourceLabel: row.source_label ?? undefined,
  };
}

function vectorParam(embedding?: number[] | null) {
  if (!embedding || embedding.length === 0) return null;
  return `[${embedding.join(',')}]`;
}

function tokensColumn(tokens?: Account['tokens']) {
  if (!tokens || (!tokens.refreshToken && !tokens.accessToken)) return null;
  return encryptSecret(JSON.stringify(tokens));
}

export async function getAccounts(): Promise<Account[]> {
  await ready();
  const rows = await query<AccountRow>('SELECT * FROM accounts ORDER BY priority, added_at');
  return rows.map(mapAccount);
}

export async function getAccount(id: string): Promise<Account | null> {
  await ready();
  const rows = await query<AccountRow>('SELECT * FROM accounts WHERE id = $1', [id]);
  return rows[0] ? mapAccount(rows[0]) : null;
}

/** Add an account, or refresh the saved tokens when the same account reconnects. */
export async function addAccount(
  account: Omit<Account, 'id' | 'addedAt' | 'priority'> & { priority?: number },
) {
  await ready();
  const rows = await query<AccountRow>(
    `INSERT INTO accounts (provider, label, email, priority, tokens_enc, quota_usage, quota_limit, demo)
     VALUES ($1, $2, $3, COALESCE($4, (SELECT COALESCE(MAX(priority), 0) + 1 FROM accounts)), $5, $6, $7, $8)
     ON CONFLICT (provider, label) DO UPDATE SET
       email = COALESCE(EXCLUDED.email, accounts.email),
       tokens_enc = COALESCE(EXCLUDED.tokens_enc, accounts.tokens_enc),
       quota_usage = COALESCE(EXCLUDED.quota_usage, accounts.quota_usage),
       quota_limit = COALESCE(EXCLUDED.quota_limit, accounts.quota_limit)
     RETURNING *`,
    [
      account.provider,
      account.label,
      account.email ?? null,
      account.priority ?? null,
      tokensColumn(account.tokens),
      account.quota?.usage ?? null,
      account.quota?.limit ?? null,
      account.demo ?? false,
    ],
  );
  return mapAccount(rows[0]);
}

export async function updateAccount(
  id: string,
  patch: Pick<Partial<Account>, 'label' | 'priority' | 'lastScanAt' | 'tokens' | 'quota'>,
) {
  await ready();
  const sets: string[] = [];
  const values: unknown[] = [];
  const add = (column: string, value: unknown) => {
    values.push(value);
    sets.push(`${column} = $${values.length}`);
  };

  if (patch.label !== undefined) add('label', patch.label);
  if (patch.priority !== undefined) add('priority', patch.priority);
  if (patch.lastScanAt !== undefined) add('last_scan_at', patch.lastScanAt);
  if (patch.tokens !== undefined) add('tokens_enc', tokensColumn(patch.tokens));
  if (patch.quota !== undefined) {
    add('quota_usage', patch.quota.usage);
    add('quota_limit', patch.quota.limit);
  }
  if (!sets.length) return getAccount(id);

  values.push(id);
  const rows = await query<AccountRow>(
    `UPDATE accounts SET ${sets.join(', ')} WHERE id = $${values.length} RETURNING *`,
    values,
  );
  return rows[0] ? mapAccount(rows[0]) : null;
}

export async function removeAccount(id: string) {
  await ready();
  const thumbs = await query<{ thumb: string }>(
    'SELECT thumb FROM photos WHERE account_id = $1',
    [id],
  );
  await query('DELETE FROM accounts WHERE id = $1', [id]);
  await query(
    `UPDATE accounts AS a
     SET priority = ranked.rank
     FROM (SELECT id, ROW_NUMBER() OVER (ORDER BY priority, added_at) AS rank FROM accounts) AS ranked
     WHERE a.id = ranked.id`,
  );
  await Promise.all(thumbs.map((row) => fs.rm(path.join(THUMB_DIR, row.thumb), { force: true })));
  return thumbs.length;
}

export async function putPhotos(photos: Photo[]) {
  if (!photos.length) return;
  await ready();

  const columns = [
    'id',
    'account_id',
    'file_id',
    'name',
    'folder',
    'mime',
    'size',
    'width',
    'height',
    'created_at',
    'modified_at',
    'phash',
    'content_hash',
    'sharpness',
    'thumb',
    'signature',
    'embedding',
    'source_label',
  ];
  const vectorIndex = columns.indexOf('embedding');

  for (let start = 0; start < photos.length; start += 40) {
    const values: unknown[] = [];
    const tuples = photos.slice(start, start + 40).map((photo) => {
      const row = [
        photo.id,
        photo.accountId,
        photo.fileId,
        photo.name,
        photo.folder,
        photo.mime,
        photo.size,
        photo.width,
        photo.height,
        photo.createdAt ?? null,
        photo.modifiedAt ?? null,
        photo.pHash,
        photo.contentHash,
        photo.sharpness,
        photo.thumb,
        photo.signature ?? null,
        vectorParam(photo.embedding),
        photo.sourceLabel ?? null,
      ];
      const base = values.length;
      values.push(...row);
      return `(${row
        .map((_, index) => `$${base + index + 1}${index === vectorIndex ? '::vector' : ''}`)
        .join(', ')})`;
    });

    await query(
      `INSERT INTO photos (${columns.join(', ')}) VALUES ${tuples.join(', ')}
       ON CONFLICT (account_id, file_id) DO UPDATE SET
         name = EXCLUDED.name,
         folder = EXCLUDED.folder,
         mime = EXCLUDED.mime,
         size = EXCLUDED.size,
         width = EXCLUDED.width,
         height = EXCLUDED.height,
         created_at = EXCLUDED.created_at,
         modified_at = EXCLUDED.modified_at,
         phash = EXCLUDED.phash,
         content_hash = EXCLUDED.content_hash,
         sharpness = EXCLUDED.sharpness,
         thumb = EXCLUDED.thumb,
         signature = EXCLUDED.signature,
         embedding = EXCLUDED.embedding,
         source_label = EXCLUDED.source_label,
         trashed = false`,
      values,
    );
  }
}

/** Newest first. The search vector stays in the database. */
export async function getPhotos(options: { accountId?: string; limit?: number } = {}) {
  await ready();
  const params: unknown[] = [];
  let sql = `SELECT ${PHOTO_COLUMNS} FROM photos p WHERE p.trashed = false`;

  if (options.accountId) {
    params.push(options.accountId);
    sql += ` AND p.account_id = $${params.length}`;
  }
  sql += ' ORDER BY p.modified_at DESC NULLS LAST, p.name';
  if (options.limit) {
    params.push(options.limit);
    sql += ` LIMIT $${params.length}`;
  }

  const rows = await query<PhotoRow>(sql, params);
  return rows.map(mapPhoto);
}

export async function getPhoto(id: string): Promise<Photo | null> {
  await ready();
  const rows = await query<PhotoRow>(`SELECT ${PHOTO_COLUMNS} FROM photos p WHERE p.id = $1`, [id]);
  return rows[0] ? mapPhoto(rows[0]) : null;
}

/** Fields the app changes after indexing. */
export async function updatePhoto(
  id: string,
  patch: { ignored?: boolean; trashed?: boolean; embedding?: number[] | null },
) {
  await ready();
  const sets: string[] = [];
  const values: unknown[] = [];
  const add = (column: string, value: unknown, cast = '') => {
    values.push(value);
    sets.push(`${column} = $${values.length}${cast}`);
  };

  if (patch.ignored !== undefined) add('ignored', patch.ignored);
  if (patch.trashed !== undefined) add('trashed', patch.trashed);
  if (patch.embedding !== undefined) add('embedding', vectorParam(patch.embedding), '::vector');
  if (!sets.length) return getPhoto(id);

  values.push(id);
  await query(`UPDATE photos SET ${sets.join(', ')} WHERE id = $${values.length}`, values);
  return getPhoto(id);
}

/** Files already indexed for one account, used to skip unchanged files on a rescan. */
export async function getPhotoFiles(accountId: string) {
  await ready();
  return query<{ file_id: string; content_hash: string; modified_at: Date | null }>(
    'SELECT file_id, content_hash, modified_at FROM photos WHERE account_id = $1',
    [accountId],
  );
}

export async function saveUpload(name: string, buffer: Buffer) {
  await ready();
  const safe = name.replace(/[^\w.\-]+/g, '_');
  const file = `${crypto.randomUUID()}-${safe}`;
  await fs.writeFile(path.join(UPLOAD_DIR, file), buffer);
  return file;
}

/** Thumbnail name is stable per file and content, so a re-index replaces the same file. */
export function thumbName(accountId: string, fileId: string, contentHash: string) {
  return `${crypto.createHash('sha1').update(`${accountId}:${fileId}:${contentHash}`).digest('hex')}.webp`;
}

export async function writeThumb(file: string, buffer: Buffer) {
  await ready();
  await fs.writeFile(path.join(THUMB_DIR, file), buffer);
}

export async function resetStore() {
  await ready();
  await query('TRUNCATE photo_actions, scan_jobs, photos, accounts CASCADE');
  await fs.rm(THUMB_DIR, { recursive: true, force: true });
  await fs.rm(UPLOAD_DIR, { recursive: true, force: true });
  await ready();
}
