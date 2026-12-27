// Pure TypeScript helper for sidebar icon presets and defaults (no React/DOM/Next imports)

export const SIDEBAR_ICON_OPTIONS = [
  'rocket',
  'shield-check',
  'code-2',
  'book-open',
  'terminal',
  'webhook',
  'layers',
  'history',
  'file-text',
  'lock',
  'key',
  'folder',
  'sparkles',
  'zap',
  'database',
  'globe',
  'cpu',
  'git-branch',
  'compass',
  'package',
  'server',
  'cloud',
  'settings',
  'bookmark',
  'tag',
  'bell',
  'star',
  'box',
  'layout-grid',
  'layout-dashboard',
  'square-pen',
  'git-fork',
  'git-commit-horizontal',
  'git-merge',
  'image',
  'activity',
  'sliders-horizontal',
  'check-circle-2',
  'folder-open',
  'folder-kanban',
  'file-code',
  'file-diff',
  'palette',
  'calendar',
  'info',
  'gauge',
  'badge-check',
  'blocks',
  'link-2',
  'list-tree',
  'search',
  'shield',
] as const;

export type SidebarIconName = (typeof SIDEBAR_ICON_OPTIONS)[number];

const GROUP_DEFAULT_ICONS: Record<string, SidebarIconName> = {
  'getting-started': 'rocket',
  authentication: 'shield-check',
  guides: 'book-open',
  'guides-tutorials': 'book-open',
  'api-reference': 'code-2',
  'sdk-cli': 'terminal',
  'cli-sdk': 'terminal',
  'webhooks-events': 'webhook',
  architecture: 'layers',
  changelog: 'history',
};

export function resolveDefaultGroupIcon(groupId: string, explicitIcon?: string): string {
  if (explicitIcon && explicitIcon.trim()) return explicitIcon.trim();
  const normalized = groupId.toLowerCase().trim();
  if (normalized in GROUP_DEFAULT_ICONS) {
    return GROUP_DEFAULT_ICONS[normalized];
  }
  if (normalized.includes('auth')) return 'shield-check';
  if (normalized.includes('api')) return 'code-2';
  if (normalized.includes('cli') || normalized.includes('sdk')) return 'terminal';
  if (normalized.includes('change')) return 'history';
  if (normalized.includes('guide')) return 'book-open';
  if (normalized.includes('webhook')) return 'webhook';
  if (normalized.includes('arch')) return 'layers';
  return 'folder';
}

export function resolveDefaultItemIcon(slug: string, explicitIcon?: string): string {
  if (explicitIcon && explicitIcon.trim()) return explicitIcon.trim();
  const normalized = slug.toLowerCase();
  if (normalized.includes('auth') || normalized.includes('oauth') || normalized.includes('pkce')) {
    return 'lock';
  }
  if (normalized.includes('key') || normalized.includes('token')) {
    return 'key';
  }
  return 'file-text';
}
