import { NextResponse } from 'next/server';
import { getPhotos } from '@/lib/store';
import { publicPhoto } from '@/lib/search';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const url = new URL(request.url);
  const accountId = url.searchParams.get('account') ?? undefined;
  const limit = Math.min(Number(url.searchParams.get('limit') ?? 500), 2000);

  const photos = await getPhotos({ accountId, limit });

  return NextResponse.json({
    total: photos.length,
    photos: photos.map(publicPhoto),
  });
}
