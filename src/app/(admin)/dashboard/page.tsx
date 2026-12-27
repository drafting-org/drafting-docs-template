import {
  getAnalyticsSnapshot,
  getShellSyncStatus,
  getSiteSettings,
  listRepoCommits,
} from '@/lib/docs-store';
import { StudioPageConfig } from '@/components/layout/StudioShell';
import { DashboardClient } from '@/components/dashboard/DashboardClient';

export const dynamic = 'force-dynamic';

export default async function DashboardPage() {
  const [snapshot, settings, commits, syncStatus] = await Promise.all([
    getAnalyticsSnapshot(30),
    getSiteSettings(),
    listRepoCommits(50),
    getShellSyncStatus(),
  ]);

  return (
    <>
      <StudioPageConfig breadcrumb="Overview" badge={`${settings.branch} · /content/docs`} />
      <DashboardClient
        initialSnapshot={snapshot}
        commits={commits}
        settings={settings}
        syncStatus={syncStatus}
      />
    </>
  );
}
