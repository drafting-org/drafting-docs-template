import { notFound } from 'next/navigation';
import {
  getDocBySlug,
  getSidebarConfig,
  getSiteSettings,
  listDocSummaries,
} from '@/lib/docs-store';
import {
  filterSidebarToPublished,
  isLivePublicDoc,
  isReservedDocFolder,
} from '@/lib/core/docStatusStore';
import { DocsReaderClient } from '@/components/docs/DocsReaderClient';

export const dynamic = 'force-dynamic';

export default async function DocsSlugPage({
  params,
}: {
  params: Promise<{ slug: string[] }>;
}) {
  const { slug } = await params;
  const [doc, sidebar, settings, allDocs] = await Promise.all([
    getDocBySlug(slug),
    getSidebarConfig(),
    getSiteSettings(),
    listDocSummaries(),
  ]);

  if (!doc || isReservedDocFolder(doc.folder) || !isLivePublicDoc(doc.frontmatter.status)) {
    notFound();
  }

  const publishedSlugs = new Set(
    allDocs
      .filter((item) => !isReservedDocFolder(item.folder) && isLivePublicDoc(item.frontmatter.status))
      .map((item) => item.slug)
  );
  const publishedSidebar = filterSidebarToPublished(sidebar, publishedSlugs);

  return <DocsReaderClient doc={doc} sidebar={publishedSidebar} settings={settings} />;
}
