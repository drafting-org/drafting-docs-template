import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  checkGitHubRealtimeStatus,
  getAdminGitHubAuthState,
  getGitHubSyncSnapshot,
  getShellCounts,
  getShellSyncStatus,
  saveGitHubSyncConfig,
  testGitHubConnection,
} from '@/lib/docs-store';
import {
  REPO_CONFIG_COOKIE_NAME,
  encodeRepoConfigCookie,
  requireSameOriginForCookieMutation,
} from '@/lib/oauth';

export const dynamic = 'force-dynamic';

const saveSyncConfigSchema = z.object({
  repository: z.string().trim().min(1).max(160),
  branch: z.string().trim().min(1).max(60),
  contentDir: z.string().trim().min(1).max(120),
  autoRebuild: z.boolean(),
});

const syncActionSchema = z.object({
  action: z.enum(['sync', 'test', 'verify']),
});

export async function GET(request: NextRequest) {
  try {
    const mode = request.nextUrl.searchParams.get('mode');
    if (mode === 'status') {
      const status = await getShellSyncStatus();
      return NextResponse.json(
        { status },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    if (mode === 'counts') {
      const counts = await getShellCounts();
      return NextResponse.json(
        { counts },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const [snapshot, appState] = await Promise.all([
      getGitHubSyncSnapshot(),
      getAdminGitHubAuthState(),
    ]);
    return NextResponse.json(
      { snapshot, appState },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    return NextResponse.json(
      { error: (error as Error).message || 'Failed to load GitHub sync status.' },
      { status: 500 }
    );
  }
}

export async function PUT(request: NextRequest) {
  const csrfError = requireSameOriginForCookieMutation(request);
  if (csrfError) return csrfError;

  try {
    const body = await request.json();
    const parsed = saveSyncConfigSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid sync configuration.' },
        { status: 400 }
      );
    }

    const encodedCookie = encodeRepoConfigCookie(parsed.data);
    await saveGitHubSyncConfig(parsed.data);
    // Re-read snapshot after setting cookie header on response; build response with latest status
    const live = await checkGitHubRealtimeStatus(parsed.data.repository, parsed.data.branch);
    const snapshot = await getGitHubSyncSnapshot();
    snapshot.config.repository = parsed.data.repository;
    snapshot.config.branch = parsed.data.branch;
    snapshot.config.contentDir = parsed.data.contentDir.startsWith('/')
      ? parsed.data.contentDir
      : `/${parsed.data.contentDir}`;
    snapshot.config.autoRebuild = parsed.data.autoRebuild;
    snapshot.connected = live.connected;
    snapshot.connectionState = live.connectionState;
    snapshot.statusLabel = live.statusLabel;
    snapshot.statusDetail = live.statusDetail;
    snapshot.repoVisibility = live.repoVisibility;
    snapshot.defaultBranch = live.defaultBranch;
    snapshot.lastCheckedAt = live.checkedAt;

    const response = NextResponse.json({ snapshot }, { headers: { 'Cache-Control': 'no-store' } });
    response.cookies.set(REPO_CONFIG_COOKIE_NAME, encodedCookie, {
      httpOnly: true,
      secure: true,
      sameSite: 'none',
      path: '/',
      maxAge: 60 * 60 * 24 * 30,
    });
    return response;
  } catch (error) {
    return NextResponse.json(
      { error: (error as Error).message || 'Failed to save sync configuration.' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const csrfError = requireSameOriginForCookieMutation(request);
  if (csrfError) return csrfError;

  try {
    const body = await request.json();
    const parsed = syncActionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid sync action.' }, { status: 400 });
    }

    if (parsed.data.action === 'test') {
      const [result, snapshot] = await Promise.all([
        testGitHubConnection(),
        getGitHubSyncSnapshot(),
      ]);
      return NextResponse.json({ result, snapshot }, { headers: { 'Cache-Control': 'no-store' } });
    }

    if (parsed.data.action === 'verify') {
      const [snapshot, state] = await Promise.all([
        getGitHubSyncSnapshot(),
        getAdminGitHubAuthState(),
      ]);
      return NextResponse.json(
        {
          snapshot,
          state,
          verifiedCount: snapshot.readyEnvCount,
          totalCount: snapshot.totalEnvCount,
        },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const live = await checkGitHubRealtimeStatus();
    if (!live.connected) {
      const snapshot = await getGitHubSyncSnapshot();
      return NextResponse.json(
        {
          snapshot,
          result: {
            ok: false,
            connectionState: live.connectionState,
            statusLabel: live.statusLabel,
            latencyMs: live.latencyMs,
            message: live.statusDetail,
          },
        },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const current = await getGitHubSyncSnapshot();
    const snapshot = await saveGitHubSyncConfig({
      repository: current.config.repository,
      branch: current.config.branch,
      contentDir: current.config.contentDir,
      autoRebuild: current.config.autoRebuild,
      lastSyncedAt: new Date().toISOString(),
      lastLatencyMs: live.latencyMs ?? undefined,
    });

    return NextResponse.json(
      {
        snapshot,
        result: {
          ok: true,
          connectionState: live.connectionState,
          statusLabel: live.statusLabel,
          latencyMs: live.latencyMs,
          message: live.statusDetail,
        },
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    return NextResponse.json(
      { error: (error as Error).message || 'Sync operation failed.' },
      { status: 500 }
    );
  }
}
