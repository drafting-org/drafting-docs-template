import { getAnalyticsSnapshot } from '@/lib/docs-store';
import { StudioPageConfig } from '@/components/layout/StudioShell';
import { AnalyticsClient } from '@/components/analytics/AnalyticsClient';

export const dynamic = 'force-dynamic';

export default async function AnalyticsPage() {
  const snapshot = await getAnalyticsSnapshot(365);

  return (
    <>
      <StudioPageConfig breadcrumb="Analytics" />
      <AnalyticsClient snapshot={snapshot} />
    </>
  );
}
