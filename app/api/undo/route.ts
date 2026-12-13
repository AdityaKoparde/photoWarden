import { NextResponse } from 'next/server';
import { undoBatch, undoLastBatch } from '@/lib/history';
import { clientKey, rateLimit } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const limiter = rateLimit(clientKey(request, 'undo'), 10, 60_000);
  if (!limiter.ok) {
    return NextResponse.json(
      { error: `Too many undo attempts. Try again in ${limiter.retryAfter} seconds.` },
      { status: 429 },
    );
  }

  const body = (await request.json().catch(() => ({}))) as { batchId?: string };
  const origin = new URL(request.url).origin;

  try {
    const result = body.batchId
      ? await undoBatch(body.batchId, origin)
      : await undoLastBatch(origin);

    return NextResponse.json({
      ...result,
      message: result.restored
        ? `Restored ${result.restored} file${result.restored === 1 ? '' : 's'}.`
        : 'There is no cleanup left to undo.',
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: String(error?.message ?? 'The undo failed.') },
      { status: 500 },
    );
  }
}
