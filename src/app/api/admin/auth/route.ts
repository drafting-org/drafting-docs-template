import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  ADMIN_SESSION_COOKIE_NAME,
  claimInitialAdminPassword,
  createAdminSessionToken,
  getAdminAuthMode,
  verifyAdminPassword,
  verifyAdminSessionToken,
} from '@/lib/db/githubAuth';
import { getAdminGitHubAuthState } from '@/lib/docs-store';
import { isAllowedRequestOrigin } from '@/lib/oauth';

export const dynamic = 'force-dynamic';

const adminAuthSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('login'),
    password: z.string().min(1).max(256),
  }),
  z.object({
    action: z.literal('claim'),
    password: z.string().min(8).max(256),
  }),
  z.object({
    action: z.literal('logout'),
  }),
]);

export async function GET(request: NextRequest) {
  const token = request.cookies.get(ADMIN_SESSION_COOKIE_NAME)?.value;
  const authenticated = verifyAdminSessionToken(token);
  const mode = await getAdminAuthMode();

  if (!authenticated) {
    return NextResponse.json(
      {
        authenticated: false,
        mode,
        needsSetup: mode === 'unclaimed',
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const state = await getAdminGitHubAuthState();
  return NextResponse.json(
    {
      authenticated: true,
      mode,
      needsSetup: false,
      state,
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function POST(request: NextRequest) {
  const origin = request.headers.get('origin');
  if (origin && !isAllowedRequestOrigin(origin, request.headers)) {
    return NextResponse.json({ error: 'Forbidden origin' }, { status: 403 });
  }

  try {
    const body = await request.json();
    const parsed = adminAuthSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid admin auth request.' },
        { status: 400 }
      );
    }

    if (parsed.data.action === 'logout') {
      const response = NextResponse.json(
        { authenticated: false },
        { headers: { 'Cache-Control': 'no-store' } }
      );
      response.cookies.set(ADMIN_SESSION_COOKIE_NAME, '', {
        httpOnly: true,
        secure: true,
        sameSite: 'none',
        path: '/',
        maxAge: 0,
      });
      return response;
    }

    if (parsed.data.action === 'claim') {
      const claimed = await claimInitialAdminPassword(parsed.data.password);
      if (!claimed.ok) {
        return NextResponse.json(
          { authenticated: false, error: claimed.error || 'Could not claim admin password.' },
          { status: 400 }
        );
      }
    } else {
      const valid = await verifyAdminPassword(parsed.data.password);
      if (!valid) {
        return NextResponse.json(
          { authenticated: false, error: 'Incorrect admin password.' },
          { status: 401 }
        );
      }
    }

    const sessionToken = createAdminSessionToken();
    const response = NextResponse.json(
      { authenticated: true },
      { headers: { 'Cache-Control': 'no-store' } }
    );
    response.cookies.set(ADMIN_SESSION_COOKIE_NAME, sessionToken, {
      httpOnly: true,
      secure: true,
      sameSite: 'none',
      path: '/',
      maxAge: 60 * 60 * 24 * 7,
    });
    return response;
  } catch (error) {
    return NextResponse.json(
      { error: (error as Error).message || 'Admin authentication failed.' },
      { status: 500 }
    );
  }
}
