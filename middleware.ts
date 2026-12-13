import { NextResponse, type NextRequest } from 'next/server';
import { isAuthed } from './lib/auth';

/** Paths that must stay reachable without a session. */
const PUBLIC = new Set([
  '/login',
  '/api/login',
  '/api/health',
  '/icon.svg',
  '/robots.txt',
  '/favicon.ico',
]);

export async function middleware(request: NextRequest) {
  const password = process.env.APP_PASSWORD;
  if (!password) return NextResponse.next();

  const { pathname, search } = request.nextUrl;
  if (PUBLIC.has(pathname) || pathname.startsWith('/_next/')) {
    return NextResponse.next();
  }

  const authed = await isAuthed(request.cookies.get('pw_auth')?.value, password);
  if (authed) return NextResponse.next();

  if (pathname.startsWith('/api/')) {
    return NextResponse.json({ error: 'Sign in required.' }, { status: 401 });
  }

  const url = request.nextUrl.clone();
  url.pathname = '/login';
  url.search = '';
  if (pathname !== '/') url.searchParams.set('next', pathname + search);
  return NextResponse.redirect(url);
}

export const config = {
  matcher: '/((?!_next/static|_next/image).*)',
};
