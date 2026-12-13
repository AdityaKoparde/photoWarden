import { NextResponse } from 'next/server';
import { listBatches } from '@/lib/history';

export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json({ batches: await listBatches() });
}
