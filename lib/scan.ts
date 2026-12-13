import type { Account, Photo } from './types';
import { analyzeImage } from './image';
import { embedImage } from './ai';
import { getAccount, getPhotoFiles, putPhotos, thumbName, updateAccount, writeThumb } from './store';
import { downloadDriveFile, listDriveFiles } from './google';
import { ensureSchema, query } from './db';

export interface ScanJob {
  id: string;
  accountId: string;
  label: string;
  status: 'running' | 'done' | 'error';
  total: number;
  done: number;
  added: number;
  skipped: number;
  failed: number;
  error?: string;
  startedAt: string;
  finishedAt?: string;
}

type JobRow = {
  id: string;
  account_id: string;
  label: string | null;
  status: string;
  total: number;
  done: number;
  added: number;
  skipped: number;
  failed: number;
  error: string | null;
  started_at: Date;
  finished_at: Date | null;
};

function mapJob(row: JobRow): ScanJob {
  return {
    id: row.id,
    accountId: row.account_id,
    label: row.label ?? 'Account',
    status: row.status as ScanJob['status'],
    total: row.total,
    done: row.done,
    added: row.added,
    skipped: row.skipped,
    failed: row.failed,
    error: row.error ?? undefined,
    startedAt: new Date(row.started_at).toISOString(),
    finishedAt: row.finished_at ? new Date(row.finished_at).toISOString() : undefined,
  };
}

const SELECT_JOB = `SELECT j.*, a.label FROM scan_jobs j JOIN accounts a ON a.id = j.account_id`;

export async function listJobs(): Promise<ScanJob[]> {
  await ensureSchema();
  const rows = await query<JobRow>(`${SELECT_JOB} ORDER BY j.started_at DESC LIMIT 30`);
  return rows.map(mapJob);
}

export interface IndexOptions {
  accountId: string;
  fileId: string;
  name: string;
  folder: string;
  mime: string;
  createdAt?: string;
  modifiedAt?: string;
  sourceLabel?: string;
  buffer: Buffer;
  contentHash?: string;
}

/** Read one image, build its hashes, thumbnail and search vector. */
export async function indexBuffer(options: IndexOptions): Promise<Photo> {
  const analysis = await analyzeImage(options.buffer);
  const thumb = thumbName(options.accountId, options.fileId, analysis.contentHash);
  await writeThumb(thumb, analysis.thumb);
  const embedding = await embedImage(analysis.thumb);
  return {
    id: crypto.randomUUID(),
    accountId: options.accountId,
    fileId: options.fileId,
    name: options.name,
    folder: options.folder,
    mime: options.mime,
    size: options.buffer.length,
    width: analysis.width,
    height: analysis.height,
    createdAt: options.createdAt,
    modifiedAt: options.modifiedAt,
    pHash: analysis.pHash,
    contentHash: options.contentHash ?? `sha1:${analysis.contentHash}`,
    sharpness: analysis.sharpness,
    thumb,
    signature: analysis.fingerprint,
    embedding: embedding ?? null,
    hasVector: Boolean(embedding),
    sourceLabel: options.sourceLabel,
  };
}

/** Create a scan job and run it in the background. Returns at once. */
export async function startScan(accountId: string, origin: string): Promise<ScanJob> {
  await ensureSchema();
  const account = await getAccount(accountId);
  if (!account || account.provider !== 'google-drive') {
    throw new Error('Connect Google Drive to scan an account.');
  }

  const rows = await query<JobRow>(
    `INSERT INTO scan_jobs (account_id) VALUES ($1)
     ON CONFLICT (account_id) WHERE status = 'running' DO NOTHING
     RETURNING *, $2::text AS label`,
    [accountId, account.label],
  );

  if (!rows[0]) {
    const running = await query<JobRow>(
      `${SELECT_JOB} WHERE j.account_id = $1 AND j.status = 'running' LIMIT 1`,
      [accountId],
    );
    if (running[0]) return mapJob(running[0]);
    throw new Error('The scan could not start. Try again.');
  }

  const job = mapJob(rows[0]);
  const jobId = job.id;
  void execute(jobId, account, origin).catch((error) =>
    finish(jobId, 'error', String(error?.message ?? error)),
  );
  return job;
}

async function finish(id: string, status: ScanJob['status'], error?: string) {
  await query('UPDATE scan_jobs SET status = $2, error = $3, finished_at = now() WHERE id = $1', [
    id,
    status,
    error ?? null,
  ]);
}

async function execute(jobId: string, account: Account, origin: string) {
  const files = await listDriveFiles(account, origin);
  await query('UPDATE scan_jobs SET total = $2 WHERE id = $1', [jobId, files.length]);

  const known = new Map((await getPhotoFiles(account.id)).map((row) => [row.file_id, row]));

  let added = 0;
  let skipped = 0;
  let failed = 0;
  let batch: Photo[] = [];

  for (let index = 0; index < files.length; index++) {
    const file = files[index];
    const current = known.get(file.id);
    const unchanged =
      current &&
      (current.modified_at?.toISOString() === file.modifiedTime ||
        (file.md5Checksum ? current.content_hash === `md5:${file.md5Checksum}` : false));

    if (unchanged) {
      skipped++;
    } else {
      try {
        const buffer = await downloadDriveFile(account, file.id, origin);
        batch.push(
          await indexBuffer({
            accountId: account.id,
            fileId: file.id,
            name: file.name,
            folder: file.path,
            mime: file.mimeType,
            createdAt: file.createdTime,
            modifiedAt: file.modifiedTime,
            contentHash: file.md5Checksum ? `md5:${file.md5Checksum}` : undefined,
            buffer,
          }),
        );
        added++;
      } catch {
        failed++;
      }
    }

    if (batch.length >= 4) {
      await putPhotos(batch);
      batch = [];
    }
    await query(
      'UPDATE scan_jobs SET done = $2, added = $3, skipped = $4, failed = $5 WHERE id = $1',
      [jobId, index + 1, added, skipped, failed],
    );
  }

  if (batch.length) await putPhotos(batch);

  await updateAccount(account.id, { lastScanAt: new Date().toISOString() });
  if (failed > 0 && added === 0 && skipped === 0) {
    await finish(jobId, 'error', 'No file could be read from this account. Check its access and try again.');
  } else {
    await finish(jobId, 'done');
  }
}
