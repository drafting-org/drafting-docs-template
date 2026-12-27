import type { HeaderNavItem, HeaderNavSubItem } from '@/lib/core/header-nav';

export type { HeaderNavItem, HeaderNavSubItem };

export type DocStatus = 'published' | 'draft';

export type ThemeMode = 'light' | 'dark';

export type ThemePreference = 'light' | 'dark' | 'system';

export type AccentPresetId = 'orange' | 'amber' | 'emerald' | 'ocean';

export type CornerRadiusOption = '8px' | '14px' | '18px' | '24px';

export type ButtonStyleOption = 'solid' | 'soft' | 'pill';

export type LogoPresetId = 'orange-book' | 'emerald-code' | 'amber-spark' | 'slate-minimal';

export type CursorEffectOption = 'none' | 'ring' | 'dot-trail' | 'spotlight' | 'crosshair';

export type ButtonZoomEffectOption = 'none' | 'dock-subtle' | 'dock-macos' | 'magnetic-pop';

export type ButtonHoverEffectOption =
  | 'none'
  | 'fill-sweep'
  | 'fill-rising'
  | 'fill-radial'
  | 'fill-shine';

export interface DocFrontmatter {
  title: string;
  description: string;
  category: string;
  status: DocStatus;
  author: string;
  updatedAt: string;
  tags: string[];
  order: number;
}

export interface TocHeading {
  id: string;
  text: string;
  level: 2 | 3;
}

export interface DocMetrics {
  wordCount: number;
  readingMinutes: number;
  headingCount: number;
  codeBlockCount: number;
  tableCount: number;
  listCount: number;
  linkCount: number;
  internalLinkCount: number;
  externalLinkCount: number;
}

export interface DocSummary {
  slug: string;
  folder: string;
  name: string;
  filePath: string;
  frontmatter: DocFrontmatter;
  metrics: DocMetrics;
  sizeBytes: number;
  mtimeIso: string;
}

export interface DocRecord extends DocSummary {
  content: string;
  headings: TocHeading[];
}

export interface FolderSummary {
  name: string;
  label: string;
  docCount: number;
  publishedCount: number;
  draftCount: number;
  totalWords: number;
  lastUpdated: string;
}

export interface SidebarItem {
  label: string;
  slug: string;
  icon?: string;
  pinned?: boolean;
}

export interface SidebarGroup {
  id: string;
  title: string;
  icon?: string;
  pinned?: boolean;
  items: SidebarItem[];
}

export interface SidebarConfig {
  groups: SidebarGroup[];
}

export interface SiteSettings {
  siteName: string;
  domain: string;
  tagline: string;
  repository: string;
  branch: string;
  defaultTheme: ThemeMode;
  themeModePreference?: ThemePreference;
  logoPreset: LogoPresetId;
  customLogoDataUrl?: string;
  accentColor: string;
  accentPreset?: AccentPresetId;
  fontPairing?: string;
  codeTheme?: string;
  cornerRadius?: CornerRadiusOption;
  buttonStyle?: ButtonStyleOption;
  enableSearch: boolean;
  enableCopyMarkdown?: boolean;
  enableToc: boolean;
  enableFeedback?: boolean;
  cursorEffect?: CursorEffectOption;
  buttonZoomEffect?: ButtonZoomEffectOption;
  buttonHoverEffect?: ButtonHoverEffectOption;
  headerNav?: HeaderNavItem[];
}

export interface StatusPoint {
  status: DocStatus;
  label: string;
  count: number;
  color: string;
}

export interface FolderStatPoint {
  folder: string;
  label: string;
  docs: number;
  published: number;
  draft: number;
  words: number;
}

export interface TimelinePoint {
  date: string;
  label: string;
  updatedDocs: number;
  cumulativeDocs: number;
  words: number;
}

export interface StructurePoint {
  element: string;
  count: number;
}

export interface AuthorStat {
  author: string;
  avatarUrl?: string;
  docs: number;
  published: number;
  words: number;
  codeBlocks: number;
  commits?: number;
}

export interface RepoAnalyticsMeta {
  fullName: string;
  defaultBranch: string;
  visibility: 'public' | 'private';
  stars: number;
  forks: number;
  openIssues: number;
  openPulls: number;
  branchesCount: number;
  sizeKb: number;
  language?: string;
  pushedAt?: string;
  totalCommits: number;
}

export interface HealthIssue {
  slug: string;
  title: string;
  severity: 'warning' | 'info';
  issue: string;
  detail: string;
}

export interface AnalyticsSnapshot {
  generatedAt: string;
  windowDays: number;
  source?: 'github' | 'github-public' | 'local' | 'unconnected';
  repository?: string;
  branch?: string;
  authRequired?: boolean;
  warning?: string;
  repoMeta?: RepoAnalyticsMeta;
  totals: {
    totalDocs: number;
    publishedDocs: number;
    draftDocs: number;
    totalFolders: number;
    totalWords: number;
    avgWordsPerDoc: number;
    totalReadingMinutes: number;
    totalCodeBlocks: number;
    totalHeadings: number;
    totalLinks: number;
    totalTables: number;
    mediaCount: number;
    sidebarItemCount: number;
    brokenSidebarLinks: number;
    totalCommits?: number;
  };
  statusBreakdown: StatusPoint[];
  folderStats: FolderStatPoint[];
  timeline: TimelinePoint[];
  commitTimeline?: Array<{ date: string; label: string; commits: number }>;
  contentStructure: StructurePoint[];
  authors: AuthorStat[];
  healthChecks: HealthIssue[];
  recentDocs: DocSummary[];
}

export interface RepoCommit {
  hash: string;
  shortHash: string;
  author: string;
  date: string;
  message: string;
}

export interface MediaAsset {
  name: string;
  url: string;
  sizeBytes: number;
  extension: string;
  updatedAt: string;
}

export interface ShellCounts {
  docs: number;
  folders: number;
  media: number;
  commits: number;
  openPulls?: number;
}
