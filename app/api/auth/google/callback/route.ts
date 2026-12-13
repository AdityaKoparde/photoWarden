import { NextResponse } from 'next/server';
import { connectFromCode, redirectUri } from '@/lib/google';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const url = new URL(request.url);
  const origin = process.env.APP_URL || url.origin;
  const code = url.searchParams.get('code');
  const error = url.searchParams.get('error');
  const state = url.searchParams.get('state');
  const expected = request.headers
    .get('cookie')
    ?.split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith('pw_oauth_state='))
    ?.split('=')[1];

  if (!state || !expected || state !== expected) {
    return NextResponse.redirect(`${origin}/?tab=accounts&error=state_mismatch`);
  }

  if (error) {
    return NextResponse.redirect(`${origin}/?tab=accounts&error=${encodeURIComponent(error)}`);
  }
  if (!code && !error) {
    return NextResponse.redirect(`${origin}/?tab=accounts&error=missing_code`);
  }
  if (!code) {
    return NextResponse.redirect(`${origin}/?tab=accounts&error=${encodeURIComponent(error!)}`);
  }

  try {
    const account = await connectFromCode(code, redirectUri(origin));
    return NextResponse.redirect(
      `${origin}/?tab=accounts&connected=${encodeURIComponent(account.label)}`,
    );
  } catch (err: any) {
    return NextResponse.redirect(
      `${origin}/?tab=accounts&error=${encodeURIComponent(String(err?.message ?? err))}`,
    );
  }
}
