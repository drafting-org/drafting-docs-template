import type { ReactNode } from 'react';
import { getShellCounts, getShellSyncStatus, getSiteSettings } from '@/lib/docs-store';
import { StudioShell } from '@/components/layout/StudioShell';

export const dynamic = 'force-dynamic';

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const [settings, counts, syncStatus] = await Promise.all([
    getSiteSettings(),
    getShellCounts(),
    getShellSyncStatus(),
  ]);

  return (
    <StudioShell settings={settings} counts={counts} syncStatus={syncStatus}>
      {children}
    </StudioShell>
  );
}
