import { NextResponse } from 'next/server';
import { sessionToken } from '@/lib/auth';
import { clientKey, rateLimit } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const limiter = rateLimit(clientKey(request, 'login'), 8, 10 * 60_000);
  if (!limiter.ok) {
    return NextResponse.json(
      { error: `Too many attempts. Try again in ${limiter.retryAfter} seconds.` },
      { status: 429, headers: { 'Retry-After': String(limiter.retryAfter) } },
    );
  }

  const body = (await request.json().catch(() => ({}))) as { password?: string };
  const password = process.env.APP_PASSWORD;

  if (!password) return NextResponse.json({ ok: true });

  if (typeof body.password !== 'string' || body.password !== password) {
    return NextResponse.json({ error: 'Wrong password.' }, { status: 401 });
  }

  const url = new URL(request.url);
  const secure =
    url.protocol === 'https:' || (process.env.APP_URL ?? '').startsWith('https://');

  const response = NextResponse.json({ ok: true });
  response.cookies.set('pw_auth', await sessionToken(password), {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 24 * 30,
    secure,
  });
  return response;
}
