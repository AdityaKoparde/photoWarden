import { NextResponse } from 'next/server';
import { getAccounts, getPhotos } from '@/lib/store';
import { findDuplicates } from '@/lib/dedupe';
import { googleConfigured } from '@/lib/google';
import { modelState } from '@/lib/ai';
import { hasDatabase } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function GET() {
  const accounts = await getAccounts();
  const photos = await getPhotos();
  const priorities = new Map(accounts.map((account) => [account.id, account.priority]));
  const groups = findDuplicates(photos, priorities);

  const counts: Record<string, number> = {};
  for (const photo of photos) counts[photo.accountId] = (counts[photo.accountId] ?? 0) + 1;

  return NextResponse.json({
    accounts: accounts.map(({ tokens, ...rest }) => ({ ...rest, connected: Boolean(tokens?.refreshToken) })),
    counts,
    stats: {
      photos: photos.length,
      accounts: accounts.length,
      groups: groups.length,
      wastedBytes: groups.reduce((sum, group) => sum + group.reclaimable, 0),
      totalBytes: photos.reduce((sum, photo) => sum + photo.size, 0),
      embedded: photos.filter((photo) => photo.hasVector).length,
    },
    model: modelState(),
    googleConfigured: googleConfigured(),
    passwordProtected: Boolean(process.env.APP_PASSWORD),
    database: hasDatabase() ? 'neon' : 'missing',
  });
}
