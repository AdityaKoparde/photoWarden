import { NextResponse } from 'next/server';
import { addAccount, getAccounts, putPhotos, saveUpload } from '@/lib/store';
import type { Photo } from '@/lib/types';
import { indexBuffer } from '@/lib/scan';
import { clientKey, rateLimit } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 300;

const MAX_BYTES = 30 * 1024 * 1024;

export async function POST(request: Request) {
  const limiter = rateLimit(clientKey(request, 'upload'), 20, 60_000);
  if (!limiter.ok) {
    return NextResponse.json(
      { error: `Too many uploads. Try again in ${limiter.retryAfter} seconds.` },
      { status: 429 },
    );
  }

  const form = await request.formData().catch(() => null);
  if (!form) return NextResponse.json({ error: 'No files received.' }, { status: 400 });

  const files = form.getAll('files').filter((f): f is File => f instanceof File);
  if (!files.length) return NextResponse.json({ error: 'No files received.' }, { status: 400 });

  let accountId = String(form.get('accountId') ?? '');
  if (!accountId) {
    const existing = (await getAccounts()).find(
      (a) => a.provider === 'upload' && a.label === 'My uploaded photos',
    );
    const account =
      existing ??
      (await addAccount({
        provider: 'upload',
        label: 'My uploaded photos',
        priority: 99,
      }));
    accountId = account.id;
  }

  const added: string[] = [];
  const failed: string[] = [];
  const photos: Photo[] = [];

  for (const file of files) {
    if (!file.type.startsWith('image/') || file.size > MAX_BYTES) {
      failed.push(`${file.name}: not a supported image under 30 MB`);
      continue;
    }
    try {
      const buffer = Buffer.from(await file.arrayBuffer());
      const stored = await saveUpload(file.name, buffer);
      photos.push(
        await indexBuffer({
          accountId,
          fileId: `upload:${stored}`,
          name: file.name,
          folder: 'Uploaded to PhotoWarden',
          mime: file.type || 'image/jpeg',
          modifiedAt: new Date(file.lastModified || Date.now()).toISOString(),
          sourceLabel: file.name,
          buffer,
        }),
      );
      added.push(file.name);
    } catch (error: any) {
      failed.push(`${file.name}: ${String(error?.message ?? error)}`);
    }
  }

  await putPhotos(photos);
  return NextResponse.json({ accountId, added, failed });
}
