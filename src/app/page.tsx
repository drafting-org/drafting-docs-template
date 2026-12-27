import { getSiteSettings, listDocSummaries } from '@/lib/docs-store';
import { isLivePublicDoc, isReservedDocFolder } from '@/lib/core/docStatusStore';
import { LandingPageClient } from './LandingPageClient';

export const dynamic = 'force-dynamic';

export default async function LandingPage() {
  const [settings, docs] = await Promise.all([getSiteSettings(), listDocSummaries()]);

  const searchDocs = docs
    .filter((doc) => !isReservedDocFolder(doc.folder) && isLivePublicDoc(doc.frontmatter.status))
    .map((doc) => ({
      slug: doc.slug,
      title: doc.frontmatter.title,
      folder: doc.folder,
    }));

  return (
    <LandingPageClient
      siteName={settings.siteName}
      customLogoUrl={settings.customLogoDataUrl}
      accentColor={settings.accentColor}
      headerNav={settings.headerNav}
      searchDocs={searchDocs}
    />
  );
}
