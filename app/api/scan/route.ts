import { NextResponse } from 'next/server';
import { getAccounts } from '@/lib/store';
import { listJobs, startScan } from '@/lib/scan';
import { clientKey, rateLimit } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json({ jobs: await listJobs() });
}

export async function POST(request: Request) {
  const limiter = rateLimit(clientKey(request, 'scan'), 10, 60_000);
  if (!limiter.ok) {
    return NextResponse.json(
      { error: `Too many scans. Try again in ${limiter.retryAfter} seconds.` },
      { status: 429, headers: { 'Retry-After': String(limiter.retryAfter) } },
    );
  }

  const body = (await request.json().catch(() => ({}))) as { accountId?: string };
  const origin = new URL(request.url).origin;
  const accounts = await getAccounts();

  const targets = body.accountId
    ? accounts.filter((account) => account.id === body.accountId)
    : accounts.filter((account) => account.provider === 'google-drive');

  if (!targets.length) {
    return NextResponse.json(
      {
        error: body.accountId
          ? 'Account not found.'
          : 'No Google Drive account is connected yet.',
      },
      { status: 400 },
    );
  }

  for (const account of targets) {
    await startScan(account.id, origin).catch(() => undefined);
  }

  return NextResponse.json({ started: targets.length, jobs: await listJobs() });
}
