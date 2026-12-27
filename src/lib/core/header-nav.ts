export interface HeaderNavSubItem {
  id: string;
  label: string;
  href: string;
  description?: string;
  openInNewTab?: boolean;
}

export interface HeaderNavItem {
  id: string;
  label: string;
  href: string;
  openInNewTab?: boolean;
  children?: HeaderNavSubItem[];
}

export const DEFAULT_HEADER_NAV: HeaderNavItem[] = [
  {
    id: 'nav-docs',
    label: 'Docs',
    href: '/docs',
    children: [
      {
        id: 'sub-intro',
        label: 'Introduction',
        href: '/docs/getting-started/introduction',
        description: 'Overview and core concepts',
      },
      {
        id: 'sub-quickstart',
        label: 'Quickstart',
        href: '/docs/getting-started/quickstart',
        description: 'Launch your docs site in minutes',
      },
      {
        id: 'sub-install',
        label: 'Installation',
        href: '/docs/getting-started/installation',
        description: 'Local setup and environment config',
      },
    ],
  },
  {
    id: 'nav-guides',
    label: 'Guides',
    href: '/docs/guides/authoring-mdx',
    children: [
      {
        id: 'sub-mdx',
        label: 'Authoring MDX',
        href: '/docs/guides/authoring-mdx',
        description: 'Components, callouts, and code blocks',
      },
      {
        id: 'sub-sidebar',
        label: 'Sidebar Navigation',
        href: '/docs/guides/navigation-sidebar',
        description: 'Organizing docs groups and links',
      },
      {
        id: 'sub-themes',
        label: 'Custom Themes',
        href: '/docs/guides/custom-themes',
        description: 'Light, dark, and brand styling',
      },
    ],
  },
  {
    id: 'nav-api',
    label: 'API Reference',
    href: '/docs/api-reference/authentication',
  },
  {
    id: 'nav-changelog',
    label: 'Changelog',
    href: '/docs/changelog/v2-0-release',
  },
];

export function isSafeHref(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/') || trimmed.startsWith('#')) {
    return !trimmed.startsWith('//');
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function createNavItemId(prefix = 'nav'): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now().toString(36)}-${rand}`;
}

export function reorderList<T>(list: T[], fromIndex: number, toIndex: number): T[] {
  if (
    fromIndex === toIndex ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= list.length ||
    toIndex >= list.length
  ) {
    return list;
  }
  const next = list.slice();
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

export function normalizeHeaderNav(input: unknown): HeaderNavItem[] {
  if (!Array.isArray(input)) {
    return DEFAULT_HEADER_NAV.map((item) => ({
      ...item,
      children: item.children ? item.children.map((sub) => ({ ...sub })) : [],
    }));
  }

  const normalized: HeaderNavItem[] = [];
  for (let i = 0; i < input.length; i += 1) {
    const raw = input[i] as Record<string, unknown> | null;
    if (!raw || typeof raw !== 'object') continue;
    const label = typeof raw.label === 'string' ? raw.label.trim() : '';
    const href = typeof raw.href === 'string' ? raw.href.trim() : '';
    if (!label || !isSafeHref(href)) continue;

    const children: HeaderNavSubItem[] = [];
    if (Array.isArray(raw.children)) {
      for (let j = 0; j < raw.children.length; j += 1) {
        const subRaw = raw.children[j] as Record<string, unknown> | null;
        if (!subRaw || typeof subRaw !== 'object') continue;
        const subLabel = typeof subRaw.label === 'string' ? subRaw.label.trim() : '';
        const subHref = typeof subRaw.href === 'string' ? subRaw.href.trim() : '';
        if (!subLabel || !isSafeHref(subHref)) continue;
        children.push({
          id:
            typeof subRaw.id === 'string' && subRaw.id.trim()
              ? subRaw.id.trim()
              : `sub-${i}-${j}`,
          label: subLabel.slice(0, 48),
          href: subHref.slice(0, 240),
          description:
            typeof subRaw.description === 'string' && subRaw.description.trim()
              ? subRaw.description.trim().slice(0, 80)
              : undefined,
          openInNewTab: Boolean(subRaw.openInNewTab),
        });
      }
    }

    normalized.push({
      id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : `nav-${i}`,
      label: label.slice(0, 40),
      href: href.slice(0, 240),
      openInNewTab: Boolean(raw.openInNewTab),
      children,
    });
  }

  return normalized;
}
