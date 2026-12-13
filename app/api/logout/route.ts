import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const origin = process.env.APP_URL || new URL(request.url).origin;
  const response = NextResponse.redirect(`${origin}/login`);
  response.cookies.set('pw_auth', '', {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
  return response;
}
