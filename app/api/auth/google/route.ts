import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { authUrl, googleConfigured, redirectUri } from '@/lib/google';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const origin = process.env.APP_URL || new URL(request.url).origin;
  if (!googleConfigured()) {
    return NextResponse.redirect(`${origin}/?tab=accounts&error=google_not_configured`);
  }

  const state = crypto.randomBytes(16).toString('hex');
  const response = NextResponse.redirect(authUrl(redirectUri(origin), state));
  response.cookies.set('pw_oauth_state', state, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 600,
    secure:
      new URL(request.url).protocol === 'https:' ||
      (process.env.APP_URL ?? '').startsWith('https://'),
  });
  return response;
}
