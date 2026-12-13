import { NextResponse } from 'next/server';
import { getAccounts } from '@/lib/store';
import { publicPhoto, searchLibrary } from '@/lib/search';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const q = new URL(request.url).searchParams.get('q')?.trim() ?? '';
  const accounts = await getAccounts();

  if (!q) {
    return NextResponse.json({ mode: 'keyword', hits: [], accounts: {} });
  }

  const result = await searchLibrary(q, accounts);
  return NextResponse.json({
    mode: result.mode,
    accounts: result.accountMap,
    hits: result.hits.map((hit) => ({
      score: Math.round(hit.score * 1000) / 1000,
      semantic: Math.round(hit.semantic * 1000) / 1000,
      photo: publicPhoto(hit.photo),
    })),
  });
}
