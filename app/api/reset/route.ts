import { NextResponse } from 'next/server';
import { resetStore } from '@/lib/store';
import { clientKey, rateLimit } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const limiter = rateLimit(clientKey(request, 'reset'), 3, 60_000);
  if (!limiter.ok) {
    return NextResponse.json(
      { error: `Too many resets. Try again in ${limiter.retryAfter} seconds.` },
      { status: 429 },
    );
  }
  await resetStore();
  return NextResponse.json({ ok: true });
}
