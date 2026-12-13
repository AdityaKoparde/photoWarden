import { NextResponse } from 'next/server';
import { getAccounts, getPhoto, updatePhoto } from '@/lib/store';
import { trashDriveFile } from '@/lib/google';
import { recordTrashBatch } from '@/lib/history';
import { clientKey, rateLimit } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';

type Action = 'trash' | 'ignore' | 'restore';

interface Moved {
  photoId: string;
  accountId: string;
  fileId: string;
  name: string;
  accountLabel: string;
}

export async function POST(request: Request) {
  const limiter = rateLimit(clientKey(request, 'act'), 40, 60_000);
  if (!limiter.ok) {
    return NextResponse.json(
      { error: `Too many requests. Try again in ${limiter.retryAfter} seconds.` },
      { status: 429, headers: { 'Retry-After': String(limiter.retryAfter) } },
    );
  }

  const body = (await request.json().catch(() => ({}))) as {
    photoIds?: string[];
    action?: Action;
    dryRun?: boolean;
  };
  const ids = (body.photoIds ?? []).slice(0, 200);
  const action = body.action ?? 'trash';
  const dryRun = body.dryRun ?? true;
  const origin = new URL(request.url).origin;

  if (!ids.length) {
    return NextResponse.json({ error: 'No photos selected.' }, { status: 400 });
  }

  const accounts = await getAccounts();
  const results: { id: string; ok: boolean; message: string }[] = [];
  const moved: Moved[] = [];

  for (const id of ids) {
    const photo = await getPhoto(id);
    if (!photo) {
      results.push({ id, ok: false, message: 'Photo is not in the library.' });
      continue;
    }

    if (action === 'restore') {
      await updatePhoto(id, { ignored: false });
      results.push({ id, ok: true, message: 'Marked as a real photo again.' });
      continue;
    }

    if (action === 'ignore') {
      await updatePhoto(id, { ignored: true });
      results.push({ id, ok: true, message: 'Hidden from the duplicate report.' });
      continue;
    }

    const account = accounts.find((entry) => entry.id === photo.accountId);
    if (!account) {
      results.push({ id, ok: false, message: 'The account of this photo is missing.' });
      continue;
    }

    if (dryRun) {
      results.push({
        id,
        ok: true,
        message: `Test mode: nothing changed. Would remove ${photo.name} from ${account.label}.`,
      });
      continue;
    }

    try {
      if (account.provider === 'google-drive') {
        await trashDriveFile(account, photo.fileId, origin);
      }
      await updatePhoto(id, { trashed: true });
      moved.push({
        photoId: photo.id,
        accountId: account.id,
        fileId: photo.fileId,
        name: photo.name,
        accountLabel: account.label,
      });
      results.push({
        id,
        ok: true,
        message:
          account.provider === 'google-drive'
            ? `${photo.name} moved to the Drive trash.`
            : `${photo.name} removed from the library.`,
      });
    } catch (error: any) {
      results.push({ id, ok: false, message: String(error?.message ?? error) });
    }
  }

  const batchId = moved.length ? await recordTrashBatch(moved) : null;

  return NextResponse.json({ results, dryRun, action, batchId });
}
