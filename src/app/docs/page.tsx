import { redirect } from 'next/navigation';
import { getSidebarConfig, listDocSummaries } from '@/lib/docs-store';
import {
  filterSidebarToPublished,
  isLivePublicDoc,
  isReservedDocFolder,
} from '@/lib/core/docStatusStore';
import { EmptyState } from '@/components/ui/EmptyState';
import { LinkButton } from '@/components/ui/Button';

export const dynamic = 'force-dynamic';

export default async function DocsIndexPage() {
  const [sidebar, allDocs] = await Promise.all([getSidebarConfig(), listDocSummaries()]);
  const publishedDocs = allDocs.filter(
    (doc) => !isReservedDocFolder(doc.folder) && isLivePublicDoc(doc.frontmatter.status)
  );
  const publishedSlugs = new Set(publishedDocs.map((doc) => doc.slug));
  const publishedSidebar = filterSidebarToPublished(sidebar, publishedSlugs);

  const firstSidebarSlug = publishedSidebar.groups[0]?.items[0]?.slug;
  if (firstSidebarSlug && publishedSlugs.has(firstSidebarSlug)) {
    redirect(`/docs/${firstSidebarSlug}`);
  }
  if (publishedDocs.length > 0) {
    redirect(`/docs/${publishedDocs[0].slug}`);
  }

  return (
    <div className="mx-auto max-w-xl px-6 py-20">
      <EmptyState
        title="No published documentation pages yet"
        description="Only published pages appear on the live site. Publish a document in the editor to display it here."
        action={
          <LinkButton href="/editor" variant="primary">
            Open Editor
          </LinkButton>
        }
      />
    </div>
  );
}
