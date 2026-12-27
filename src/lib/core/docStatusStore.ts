import type { DocStatus, SidebarConfig } from '@/types/docs';

export const RESERVED_STATUS_FOLDER = 'status';
export const STATUS_MANIFEST_FILENAME = 'index.json';
export const STATUS_MANIFEST_RELATIVE_PATH = `${RESERVED_STATUS_FOLDER}/${STATUS_MANIFEST_FILENAME}`;

const VALID_STATUSES: readonly DocStatus[] = [
  'published',
  'draft',
] as const;

export interface DocStatusEntry {
  status: DocStatus;
  updatedAt: string;
  author?: string;
}

export interface DocStatusManifest {
  version: 1;
  updatedAt: string;
  statuses: Record<string, DocStatusEntry>;
}

export function isReservedDocFolder(folder: string): boolean {
  return folder.trim().toLowerCase() === RESERVED_STATUS_FOLDER;
}

export function normalizeDocStatusValue(value: unknown, fallback: DocStatus = 'draft'): DocStatus {
  if (typeof value === 'string' && VALID_STATUSES.includes(value as DocStatus)) {
    return value as DocStatus;
  }
  return fallback;
}

export function createEmptyStatusManifest(): DocStatusManifest {
  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    statuses: {},
  };
}

export function parseStatusManifest(rawJson: string | null | undefined): DocStatusManifest {
  if (!rawJson || !rawJson.trim()) {
    return createEmptyStatusManifest();
  }
  try {
    const parsed = JSON.parse(rawJson) as {
      version?: unknown;
      updatedAt?: unknown;
      statuses?: unknown;
    };
    const statuses: Record<string, DocStatusEntry> = {};
    if (parsed && typeof parsed.statuses === 'object' && parsed.statuses !== null) {
      for (const [slug, rawEntry] of Object.entries(parsed.statuses as Record<string, unknown>)) {
        if (!slug || typeof rawEntry !== 'object' || rawEntry === null) continue;
        const entry = rawEntry as Record<string, unknown>;
        statuses[slug] = {
          status: normalizeDocStatusValue(entry.status, 'draft'),
          updatedAt:
            typeof entry.updatedAt === 'string' && entry.updatedAt.trim()
              ? entry.updatedAt.trim()
              : new Date().toISOString(),
          ...(typeof entry.author === 'string' && entry.author.trim()
            ? { author: entry.author.trim() }
            : {}),
        };
      }
    }
    return {
      version: 1,
      updatedAt:
        typeof parsed?.updatedAt === 'string' && parsed.updatedAt.trim()
          ? parsed.updatedAt.trim()
          : new Date().toISOString(),
      statuses,
    };
  } catch {
    return createEmptyStatusManifest();
  }
}

export function upsertStatusManifestEntry(
  manifest: DocStatusManifest,
  slug: string,
  entry: DocStatusEntry
): DocStatusManifest {
  const nowIso = new Date().toISOString();
  return {
    version: 1,
    updatedAt: nowIso,
    statuses: {
      ...manifest.statuses,
      [slug]: {
        status: normalizeDocStatusValue(entry.status, 'draft'),
        updatedAt: entry.updatedAt || nowIso,
        ...(entry.author?.trim() ? { author: entry.author.trim() } : {}),
      },
    },
  };
}

export function removeStatusManifestEntry(
  manifest: DocStatusManifest,
  slug: string
): DocStatusManifest {
  if (!(slug in manifest.statuses)) return manifest;
  const nextStatuses = { ...manifest.statuses };
  delete nextStatuses[slug];
  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    statuses: nextStatuses,
  };
}

export function serializeStatusManifest(manifest: DocStatusManifest): string {
  const sortedKeys = Object.keys(manifest.statuses).sort((a, b) => a.localeCompare(b));
  const sortedStatuses: Record<string, DocStatusEntry> = {};
  for (const key of sortedKeys) {
    sortedStatuses[key] = manifest.statuses[key];
  }
  return `${JSON.stringify(
    {
      version: 1,
      updatedAt: manifest.updatedAt,
      statuses: sortedStatuses,
    },
    null,
    2
  )}\n`;
}

export function getEffectiveDocStatus(
  manifest: DocStatusManifest,
  slug: string,
  frontmatterStatus: DocStatus
): DocStatus {
  const override = manifest.statuses[slug];
  if (override) {
    return normalizeDocStatusValue(override.status, frontmatterStatus);
  }
  return normalizeDocStatusValue(frontmatterStatus, 'draft');
}

export function isLivePublicDoc(status: DocStatus): boolean {
  return status === 'published';
}

export function filterSidebarToPublished(
  sidebar: SidebarConfig,
  publishedSlugs: Set<string>
): SidebarConfig {
  const groups = sidebar.groups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => {
        const folder = item.slug.split('/')[0] || '';
        if (isReservedDocFolder(folder)) return false;
        return publishedSlugs.has(item.slug);
      }),
    }))
    .filter((group) => group.items.length > 0);
  return { groups };
}
