import { NextRequest, NextResponse } from 'next/server';
import {
  REPO_CONFIG_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  deleteOAuthSession,
  requireSameOriginForCookieMutation,
} from '@/lib/oauth';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const csrfError = requireSameOriginForCookieMutation(request);
  if (csrfError) return csrfError;

  deleteOAuthSession(request.cookies.get(SESSION_COOKIE_NAME)?.value);

  const response = NextResponse.json(
    { ok: true, oauthConnected: false },
    { headers: { 'Cache-Control': 'no-store' } }
  );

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
