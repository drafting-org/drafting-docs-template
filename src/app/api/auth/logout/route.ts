import { NextRequest, NextResponse } from 'next/server';
import {
  REPO_CONFIG_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  deleteOAuthSession,
  isAllowedRequestOrigin,
} from '@/lib/oauth';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  if (!isAllowedRequestOrigin(request.headers.get('origin'), request.headers)) {
    return NextResponse.json({ error: 'Forbidden origin' }, { status: 403 });
  }

  deleteOAuthSession(request.cookies.get(SESSION_COOKIE_NAME)?.value);

  const response = NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
  const clearOpts = {
    httpOnly: true,
    secure: true,
    sameSite: 'none' as const,
    path: '/',
    maxAge: 0,
  };
  response.cookies.set(SESSION_COOKIE_NAME, '', clearOpts);
  response.cookies.set(REPO_CONFIG_COOKIE_NAME, '', clearOpts);
  return response;
}
