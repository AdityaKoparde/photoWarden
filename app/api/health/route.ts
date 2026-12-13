import { NextResponse } from 'next/server';
import { query } from '@/lib/db';
import { modelState } from '@/lib/ai';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    await query('SELECT 1');
  } catch (error: any) {
    console.error('[health] database check failed:', String(error?.message ?? error));
    return NextResponse.json({ ok: false, database: 'down' }, { status: 503 });
  }

  return NextResponse.json({
    ok: true,
    database: 'up',
    imageSearch: modelState().state,
    time: new Date().toISOString(),
  });
}
