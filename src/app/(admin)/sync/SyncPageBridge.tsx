'use client';

import { useRouter } from 'next/navigation';
import type { GitHubSyncSnapshot, ShellSyncStatus } from '@/lib/core/github-sync';
import type { GitHubAuthState, GitHubRepoSelection } from '@/lib/core/githubTypes';
import { GitHubSetupView } from '@/components/admin/GitHubSetupView';
import {
  STUDIO_SETTINGS_EVENT,
  STUDIO_SYNC_STATUS_EVENT,
  StudioPageConfig,
} from '@/components/layout/StudioShell';

interface SyncPageBridgeProps {
  initialSnapshot: GitHubSyncSnapshot;
  initialAuthState: GitHubAuthState;
}

export function SyncPageBridge({ initialSnapshot, initialAuthState }: SyncPageBridgeProps) {
  const router = useRouter();

  const handleRepoSaved = (selection: GitHubRepoSelection) => {
    window.dispatchEvent(
      new CustomEvent(STUDIO_SETTINGS_EVENT, {
        detail: {
          repository: selection.repository,
          branch: selection.branch,
        },
      })
    );
  };

  const handleStatusUpdated = (status: ShellSyncStatus) => {
    window.dispatchEvent(new CustomEvent(STUDIO_SYNC_STATUS_EVENT, { detail: status }));
  };

  const handleWorkspaceReloadNeeded = () => {
    router.refresh();
  };

  return (
    <>
      <StudioPageConfig
        breadcrumb="GitHub App & Sync"
        badge={initialAuthState.appConfig.appSlug || initialSnapshot.config.repository || undefined}
        showSearch={true}
      />
      <GitHubSetupView
        initialState={initialAuthState}
        initialSyncSnapshot={initialSnapshot}
        setupPath="/sync"
        links={{
          dashboard: '/dashboard',
          documents: '/documents',
          sync: '/sync',
          commits: '/commits',
          docs: '/docs',
          home: '/',
        }}
        onRepoSaved={handleRepoSaved}
        onStatusUpdated={handleStatusUpdated}
        onWorkspaceReloadNeeded={handleWorkspaceReloadNeeded}
      />
    </>
  );
}
