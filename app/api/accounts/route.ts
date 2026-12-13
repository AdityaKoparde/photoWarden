import { NextResponse } from 'next/server';
import { getAccounts, removeAccount, updateAccount } from '@/lib/store';
import { seedDemo } from '@/lib/demo';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { provider?: string };
  if (body.provider === 'demo') {
    const result = await seedDemo();
    return NextResponse.json({
      ...result,
      message: result.seeded
        ? 'Sample library added.'
        : 'The sample library is already in place.',
    });
  }
  return NextResponse.json({ error: 'Unknown provider.' }, { status: 400 });
}

export async function DELETE(request: Request) {
  const id = new URL(request.url).searchParams.get('id');
  if (!id) return NextResponse.json({ error: 'Missing account id.' }, { status: 400 });
  const removed = await removeAccount(id);
  return NextResponse.json({ removed });
}

export async function PATCH(request: Request) {
  const body = (await request.json().catch(() => ({}))) as {
    id?: string;
    direction?: 'up' | 'down';
    label?: string;
    priority?: number;
  };
  const accounts = await getAccounts();
  const account = accounts.find((a) => a.id === body.id);
  if (!account) return NextResponse.json({ error: 'Account not found.' }, { status: 404 });

  if (body.label !== undefined) {
    await updateAccount(account.id, { label: body.label });
    return NextResponse.json({ ok: true });
  }

  const index = accounts.findIndex((a) => a.id === account.id);
  const swapWith = body.direction === 'up' ? index - 1 : index + 1;
  if (swapWith < 0 || swapWith >= accounts.length) {
    return NextResponse.json({ ok: true, moved: false });
  }
  const other = accounts[swapWith];
  await updateAccount(account.id, { priority: other.priority });
  await updateAccount(other.id, { priority: account.priority });
  return NextResponse.json({ ok: true, moved: true });
}
