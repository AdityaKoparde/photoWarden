import { NextResponse } from 'next/server';
import { getAccounts, getPhotos } from '@/lib/store';
import { findDuplicates } from '@/lib/dedupe';
import { publicPhoto } from '@/lib/search';

export const dynamic = 'force-dynamic';

export async function GET() {
  const [accounts, photos] = await Promise.all([getAccounts(), getPhotos()]);
  const priorities = new Map(accounts.map((a) => [a.id, a.priority]));
  const groups = findDuplicates(photos, priorities);

  return NextResponse.json({
    ignored: photos.filter((p) => p.ignored && !p.trashed).map(publicPhoto),
    accounts: Object.fromEntries(
      accounts.map((a) => [a.id, { label: a.label, provider: a.provider, email: a.email }]),
    ),
    groups: groups.map((group) => ({
      id: group.id,
      kind: group.kind,
      similarity: Math.round(group.similarity * 1000) / 1000,
      reclaimable: group.reclaimable,
      keep: { photo: publicPhoto(group.keep.photo), score: group.keep.score, parts: group.keep.parts },
      remove: group.remove.map((entry) => ({
        photo: publicPhoto(entry.photo),
        score: entry.score,
        parts: entry.parts,
      })),
      photos: group.photos.map(publicPhoto),
    })),
  });
}
