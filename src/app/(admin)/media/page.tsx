import { listMediaAssets } from '@/lib/docs-store';
import { StudioPageConfig } from '@/components/layout/StudioShell';
import { MediaClient } from '@/components/media/MediaClient';

export const dynamic = 'force-dynamic';

export default async function MediaPage() {
  const assets = await listMediaAssets();

  return (
    <>
      <StudioPageConfig breadcrumb="Media" />
      <MediaClient initialAssets={assets} />
    </>
  );
}
