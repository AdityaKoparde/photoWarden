import { ensureSchema, query } from './db';
import { getAccount, updatePhoto } from './store';
import { untrashDriveFile } from './google';
import type { Account } from './types';

export interface CleanupBatch {
  id: string;
  createdAt: string;
  count: number;
  undone: boolean;
  sample: string;
}

type ActionRow = {
  id: string;
  batch_id: string;
  photo_id: string;
  account_id: string;
  file_id: string;
  name: string;
  account_label: string;
  undone: boolean;
  created_at: Date;
  total?: string;
};

/** Record what a real cleanup moved, so it can be undone. */
export async function recordTrashBatch(
  entries: { photoId: string; accountId: string; fileId: string; name: string; accountLabel: string }[],
) {
  if (!entries.length) return null;
  await ensureSchema();

  const batchId = crypto.randomUUID();
  const values: unknown[] = [batchId];
  const tuples = entries.map((entry) => {
    const base = values.length;
    values.push(entry.photoId, entry.accountId, entry.fileId, entry.name, entry.accountLabel);
    return `($1, $${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 5}, 'trash')`;
  });

  await query(
    `INSERT INTO photo_actions (batch_id, photo_id, account_id, file_id, name, account_label, action)
     VALUES ${tuples.join(', ')}`,
    values,
  );
  return batchId;
}

export async function listBatches(): Promise<CleanupBatch[]> {
  await ensureSchema();
  const rows = await query<ActionRow>(
    `SELECT batch_id, COUNT(*)::text AS total, MIN(created_at) AS created_at,
            BOOL_AND(undone) AS undone, MIN(name) AS name
     FROM photo_actions
     GROUP BY batch_id
     ORDER BY MIN(created_at) DESC
     LIMIT 8`,
  );
  return rows.map((row) => ({
    id: row.batch_id,
    createdAt: new Date(row.created_at).toISOString(),
    count: Number(row.total ?? 0),
    undone: row.undone,
    sample: row.name,
  }));
}

export async function undoLastBatch(origin: string) {
  await ensureSchema();
  const rows = await query<{ batch_id: string }>(
    `SELECT batch_id FROM photo_actions
     WHERE undone = false
     GROUP BY batch_id
     ORDER BY MAX(created_at) DESC
     LIMIT 1`,
  );
  if (!rows[0]) return { restored: 0, batchId: null as string | null };
  return undoBatch(rows[0].batch_id, origin);
}

export async function undoBatch(batchId: string, origin: string) {
  await ensureSchema();
  const rows = await query<ActionRow>(
    'SELECT * FROM photo_actions WHERE batch_id = $1 AND undone = false',
    [batchId],
  );

  const accounts = new Map<string, Account | null>();
  const restoredIds: string[] = [];

  for (const row of rows) {
    let account = accounts.get(row.account_id);
    if (account === undefined) {
      account = await getAccount(row.account_id);
      accounts.set(row.account_id, account);
    }
    try {
      if (account?.provider === 'google-drive') {
        await untrashDriveFile(account, row.file_id, origin);
      }
      await updatePhoto(row.photo_id, { trashed: false });
      restoredIds.push(row.id);
    } catch {
      /* leave this row so a later undo can try again */
    }
  }

  if (restoredIds.length) {
    await query('UPDATE photo_actions SET undone = true WHERE id = ANY($1::uuid[])', [restoredIds]);
  }
  return { restored: restoredIds.length, batchId };
}
