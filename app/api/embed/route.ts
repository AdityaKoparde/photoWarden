import { promises as fs } from 'node:fs';
import path from 'node:path';
import { NextResponse } from 'next/server';
import { getPhotos, THUMB_DIR, updatePhoto } from '@/lib/store';
import { embedImage, ensureModel } from '@/lib/ai';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

/** Add AI search vectors to photos indexed before the model was ready. */
export async function POST() {
  const ready = await ensureModel();
  if (!ready) {
    return NextResponse.json(
      { error: 'The search model could not load. Check the internet connection and try again.' },
      { status: 503 },
    );
  }

  const missing = (await getPhotos()).filter((photo) => !photo.hasVector);
  let updated = 0;
  for (const photo of missing.slice(0, 300)) {
    try {
      const thumb = await fs.readFile(path.join(THUMB_DIR, photo.thumb));
      const embedding = await embedImage(thumb);
      if (embedding) {
        await updatePhoto(photo.id, { embedding });
        updated++;
      }
    } catch {
      /* skip this photo */
    }
  }

  return NextResponse.json({ updated, remaining: Math.max(0, missing.length - updated) });
}
