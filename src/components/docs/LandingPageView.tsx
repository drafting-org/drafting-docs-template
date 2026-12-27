'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  Folder,
  FolderOpen,
  GitBranch,
  GripVertical,
  Menu,
  Moon,
  Pin,
  Rocket,
  Search,
  Sun,
  X,
} from 'lucide-react';
import { DEFAULT_HEADER_NAV, type HeaderNavItem } from '@/lib/core/header-nav';

export interface LandingLinks {
  home: string;
  docs: string;
}

export interface LandingSearchDoc {
  slug: string;
  title: string;
  folder: string;
}

export interface LandingPageViewProps {
  siteName?: string;
  customLogoUrl?: string;
  accentColor?: string;
  headerNav?: HeaderNavItem[];
  theme?: 'light' | 'dark';
  onToggleTheme?: () => void;
  links?: Partial<LandingLinks>;
  searchDocs?: LandingSearchDoc[];
  previewRepo?: string;
  previewBranch?: string;
}

type PreviewTab = 'docs' | 'mdx' | 'sidebar';
type PkgManager = 'npm' | 'pnpm' | 'bun';

const DEFAULT_LINKS: LandingLinks = {
  home: '/',
  docs: '/docs',
};

const PKG_COMMANDS: Record<PkgManager, string> = {
  npm: 'npx create-drafting-docs@latest my-docs',
  pnpm: 'pnpm create drafting-docs my-docs',
  bun: 'bun create drafting-docs my-docs',
};

interface PreviewDocEntry {
  id: string;
  folder: string;
  file: string;
  urlPath: string;
  breadcrumb: string[];
  title: string;
  description: string;
  codeTitle: string;
  codeLang: string;
  codeText: string;
  mdxSource: string;
  toc: Array<{ label: string; note: string }>;
}

const PREVIEW_DOCS: Record<string, PreviewDocEntry> = {
  'introduction.mdx': {
    id: 'introduction.mdx',
    folder: 'getting-started',
    file: 'introduction.mdx',
    urlPath: 'docs.drafting.dev/getting-started/introduction',
    breadcrumb: ['Getting Started', 'Introduction'],
    title: 'Welcome to Drafting Docs',
    description:
      'Author technical docs as plain MDX files in GitHub and ship a fast Next.js reader with live search and analytics.',
    codeTitle: 'content/docs/getting-started/introduction.mdx',
    codeLang: 'YAML',
    codeText: `title: Introduction to Drafting Docs\nfolder: getting-started\nstatus: published\nauthor: Arman Hossen`,
    mdxSource: `---\ntitle: Introduction to Drafting Docs\ndescription: Repository-backed MDX documentation portal.\nfolder: getting-started\nstatus: published\n---\n\n## Core Principles\n\nEvery page lives under \`content/docs/\` as plain MDX.`,
    toc: [
      { label: '1. Core Principles', note: 'Files live directly in Git without an opaque CMS database.' },
      { label: '2. What You Can Manage', note: 'Documents, sidebar.json, media assets, and theme settings.' },
      { label: '3. Next Steps', note: 'Jump into Quickstart to publish your first guide in minutes.' },
    ],
  },
  'quickstart.mdx': {
    id: 'quickstart.mdx',
    folder: 'getting-started',
    file: 'quickstart.mdx',
    urlPath: 'docs.drafting.dev/getting-started/quickstart',
    breadcrumb: ['Getting Started', 'Quickstart'],
    title: 'Publish Your First Doc in 2 Minutes',
    description:
      'Scaffold a workspace, add an MDX page inside the split-pane editor, and wire it into sidebar.json.',
    codeTitle: 'terminal',
    codeLang: 'Bash',
    codeText: `npx create-drafting-docs@latest my-docs\ncd my-docs && npm run dev\n# Open http://localhost:3000/dashboard`,
    mdxSource: `---\ntitle: Quickstart\ndescription: Launch Drafting Docs locally.\nfolder: getting-started\nstatus: published\n---\n\n\`\`\`bash\nnpx create-drafting-docs@latest my-docs\ncd my-docs && npm run dev\n\`\`\``,
    toc: [
      { label: '1. Scaffold Workspace', note: 'Generates content/docs, sidebar.json, and site-settings.json.' },
      { label: '2. Write MDX Content', note: 'Use the split-pane editor with live React MDX preview.' },
      { label: '3. Order Navigation', note: 'Drag and pin groups visually inside Sidebar Builder.' },
    ],
  },
  'oauth-pkce.mdx': {
    id: 'oauth-pkce.mdx',
    folder: 'authentication',
    file: 'oauth-pkce.mdx',
    urlPath: 'docs.drafting.dev/authentication/oauth-pkce',
    breadcrumb: ['Authentication', 'OAuth2 PKCE'],
    title: 'OAuth2 PKCE Flow for CLI Clients',
    description:
      'Authenticate desktop and CLI applications securely using Proof Key for Code Exchange without embedding a client secret.',
    codeTitle: 'lib/auth.ts',
    codeLang: 'TypeScript',
    codeText: `import { createPKCEChallenge } from '@drafting/auth';\n\nconst { verifier, challenge } = await createPKCEChallenge();\n// Redirect user with S256 challenge`,
    mdxSource: `---\ntitle: OAuth2 PKCE Flow for CLI Clients\ndescription: Authenticate CLI apps without a client secret.\nfolder: authentication\nstatus: published\n---\n\n## 1. Generate a Code Verifier\n\n<Callout type="info">\n  PKCE refresh tokens automatically rotate on every exchange.\n</Callout>\n\n\`\`\`bash\nnpx @drafting/cli auth login --pkce\n\`\`\``,
    toc: [
      { label: '1. Code Verifier', note: 'Generate a high-entropy verifier and S256 challenge locally.' },
      { label: '2. Authorization URL', note: 'Redirect users to grant read/write scope on your repository.' },
      { label: '3. Token Exchange', note: 'Trade the authorization code and verifier for a short-lived token.' },
    ],
  },
  'api-keys.mdx': {
    id: 'api-keys.mdx',
    folder: 'authentication',
    file: 'api-keys.mdx',
    urlPath: 'docs.drafting.dev/authentication/api-keys',
    breadcrumb: ['Authentication', 'API Keys'],
    title: 'Managing Scoped API Keys',
    description:
      'Issue fine-grained read/write tokens for CI pipelines, preview builds, and automated documentation audits.',
    codeTitle: 'curl',
    codeLang: 'Shell',
    codeText: `curl -H "Authorization: Bearer $DRAFTING_TOKEN" \\\n  https://docs.drafting.dev/api/docs`,
    mdxSource: `---\ntitle: Scoped API Keys\ndescription: Issue read/write tokens for CI pipelines.\nfolder: authentication\nstatus: published\n---\n\nUse Bearer tokens to query \`/api/docs\` and \`/api/analytics\`.`,
    toc: [
      { label: '1. Token Scopes', note: 'Separate read-only analytics tokens from content write tokens.' },
      { label: '2. Key Rotation', note: 'Rotate credentials zero-downtime via environment variables.' },
      { label: '3. Audit Logging', note: 'Track every API write as a traceable Git commit.' },
    ],
  },
  'webhooks.mdx': {
    id: 'webhooks.mdx',
    folder: 'api',
    file: 'webhooks.mdx',
    urlPath: 'docs.drafting.dev/api/webhooks',
    breadcrumb: ['API', 'Webhooks'],
    title: 'Repository Sync Webhooks',
    description:
      'Trigger instant cache revalidation and search indexing whenever new MDX commits land on your main branch.',
    codeTitle: 'app/api/revalidate/route.ts',
    codeLang: 'TypeScript',
    codeText: `import { revalidatePath } from 'next/cache';\n\nexport async function POST() {\n  revalidatePath('/docs', 'layout');\n  return Response.json({ ok: true });\n}`,
    mdxSource: `---\ntitle: Repository Sync Webhooks\ndescription: Revalidate docs immediately on GitHub push events.\nfolder: api\nstatus: published\n---\n\nVerify HMAC-SHA256 signatures before running revalidation.`,
    toc: [
      { label: '1. Event Payloads', note: 'Subscribe to push and pull_request events on your default branch.' },
      { label: '2. Signature Verification', note: 'Validate X-Hub-Signature-256 with your webhook secret.' },
      { label: '3. Retry Policy', note: 'Return 2xx quickly to prevent duplicate webhook deliveries.' },
    ],
  },
  'rate-limits.md': {
    id: 'rate-limits.md',
    folder: 'api',
    file: 'rate-limits.md',
    urlPath: 'docs.drafting.dev/api/rate-limits',
    breadcrumb: ['API', 'Rate Limits'],
    title: 'API Rate Limits & Caching',
    description:
      'Understand default request quotas, conditional ETag headers, and best practices for high-traffic portals.',
    codeTitle: 'headers.http',
    codeLang: 'HTTP',
    codeText: `X-RateLimit-Limit: 1200\nX-RateLimit-Remaining: 1184\nCache-Control: public, s-maxage=60, stale-while-revalidate=300`,
    mdxSource: `---\ntitle: API Rate Limits\ndescription: Quotas and caching headers for docs API endpoints.\nfolder: api\nstatus: published\n---\n\nUse ETag and stale-while-revalidate headers for fast edge caching.`,
    toc: [
      { label: '1. Standard Quotas', note: 'Up to 1,200 requests per minute on cached read routes.' },
      { label: '2. Response Headers', note: 'Inspect remaining quota via X-RateLimit-Remaining.' },
      { label: '3. Backoff Strategy', note: 'Honor Retry-After with exponential jitter on 429 responses.' },
    ],
  },
};

const SIDEBAR_JSON_PREVIEW = `{
  "version": 2,
  "sections": [
    {
      "id": "getting-started",
      "title": "Getting Started",
      "pinned": true,
      "items": ["introduction.mdx", "quickstart.mdx"]
    },
    {
      "id": "authentication",
      "title": "Authentication",
      "color": "#f38020",
      "items": ["oauth-pkce.mdx", "api-keys.mdx"]
    },
    {
      "id": "api",
      "title": "API",
      "items": ["webhooks.mdx", "rate-limits.md"]
    }
  ]
}`;

function GitHubIcon({ className }: { className?: string }) {
  return <GitBranch className={className} aria-hidden="true" />;
}

export function LandingPageView({
  siteName = 'Drafting Docs',
  customLogoUrl,
  accentColor = '#F38020',
  headerNav,
  theme = 'dark',
  onToggleTheme,
  links: linksProp,
  searchDocs = [],
  previewRepo = 'acme-corp/docs',
  previewBranch = 'main',
}: LandingPageViewProps) {
  const links: LandingLinks = { ...DEFAULT_LINKS, ...linksProp };
  const navItems: HeaderNavItem[] = useMemo(
    () => (Array.isArray(headerNav) ? headerNav : DEFAULT_HEADER_NAV),
    [headerNav]
  );

  const [previewTab, setPreviewTab] = useState<PreviewTab>('docs');
  const [pkgManager, setPkgManager] = useState<PkgManager>('npm');
  const [activeDocId, setActiveDocId] = useState<string>('oauth-pkce.mdx');
  const [activeTocIndex, setActiveTocIndex] = useState<number>(0);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [openDropdownId, setOpenDropdownId] = useState<string | null>(null);
  const [mobileExpandedId, setMobileExpandedId] = useState<string | null>(null);
  const [openFolders, setOpenFolders] = useState<Record<string, boolean>>({
    'getting-started': true,
    authentication: true,
    api: false,
  });
  const [cmdKOpen, setCmdKOpen] = useState(false);
  const [cmdKQuery, setCmdKQuery] = useState('');
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const headerRef = useRef<HTMLElement | null>(null);

  const activePreviewDoc = PREVIEW_DOCS[activeDocId] ?? PREVIEW_DOCS['oauth-pkce.mdx'];
  const activeTocEntry = activePreviewDoc.toc[activeTocIndex] ?? activePreviewDoc.toc[0];

  const selectPreviewDoc = (docId: string) => {
    setActiveDocId(docId);
    setActiveTocIndex(0);
    setPreviewTab('docs');
  };

  const showToast = (msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMsg(null);
    }, 2200);
  };

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdKOpen(true);
      } else if (e.key === 'Escape') {
        setCmdKOpen(false);
        setMobileMenuOpen(false);
        setOpenDropdownId(null);
      }
    };
    const onClickOutside = (e: MouseEvent) => {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) {
        setOpenDropdownId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onClickOutside);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onClickOutside);
    };
  }, []);

  useEffect(() => {
    if (cmdKOpen) {
      const id = window.setTimeout(() => {
        searchInputRef.current?.focus();
      }, 40);
      return () => window.clearTimeout(id);
    }
    setCmdKQuery('');
    return undefined;
  }, [cmdKOpen]);

  const copyCli = (text: string, label?: string) => {
    const fallbackCopy = () => {
      try {
        const el = document.createElement('textarea');
        el.value = text;
        el.setAttribute('readonly', '');
        el.style.position = 'fixed';
        el.style.top = '-9999px';
        el.style.opacity = '0';
        document.body.appendChild(el);
        el.select();
        document.execCommand('copy');
        document.body.removeChild(el);
      } catch {
        // Ignore clipboard errors in restricted contexts.
      }
    };

    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).catch(fallbackCopy);
    } else {
      fallbackCopy();
    }
    showToast(label ?? `Copied: ${text}`);
  };

  const toggleFolder = (key: string) => {
    setOpenFolders((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const quickActions = useMemo(
    () => [
      { label: 'Read Documentation', badge: 'Docs', href: links.docs, accent: true },
      {
        label: 'Getting Started Guide',
        badge: 'Intro',
        href: `${links.docs}/getting-started/introduction`,
        accent: false,
      },
      {
        label: 'Quickstart Tutorial',
        badge: 'Guide',
        href: `${links.docs}/getting-started/quickstart`,
        accent: false,
      },
      {
        label: 'API Reference',
        badge: 'API',
        href: `${links.docs}/api-reference/authentication`,
        accent: false,
      },
    ],
    [links.docs]
  );

  const filteredDocs = useMemo(() => {
    const q = cmdKQuery.trim().toLowerCase();
    if (!q) return [];
    return searchDocs
      .filter(
        (doc) =>
          doc.title.toLowerCase().includes(q) ||
          doc.slug.toLowerCase().includes(q) ||
          doc.folder.toLowerCase().includes(q)
      )
      .slice(0, 6);
  }, [cmdKQuery, searchDocs]);

  const filteredQuickActions = useMemo(() => {
    const q = cmdKQuery.trim().toLowerCase();
    if (!q) return quickActions;
    return quickActions.filter(
      (item) =>
        item.label.toLowerCase().includes(q) || item.badge.toLowerCase().includes(q)
    );
  }, [cmdKQuery, quickActions]);

  const currentPkgCmd = PKG_COMMANDS[pkgManager];

  return (
    <div className="landing-root min-h-screen antialiased selection:bg-orange-500/30">
      {/* Sticky Liquid Glass Capsule Navbar */}
      <header ref={headerRef} className="sticky top-4 z-40 px-4 sm:px-6 pointer-events-none">
        <div className="landing-glossy-navbar pointer-events-auto max-w-6xl mx-auto px-4 sm:px-5 h-[62px] rounded-full flex items-center justify-between gap-4">
          <div className="landing-glass-sheen" aria-hidden="true" />

          {/* Left: Brand Logo + Name */}
          <a href={links.home} className="relative z-10 flex items-center gap-2.5 shrink-0">
            {customLogoUrl && customLogoUrl.startsWith('data:image/') ? (
              <span className="inline-flex items-center justify-center w-8 h-8 rounded-full shrink-0 overflow-hidden shadow-sm ring-1 ring-white/40">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={customLogoUrl} alt={siteName} className="w-full h-full object-cover" />
              </span>
            ) : (
              <span
                className="inline-flex items-center justify-center w-8 h-8 rounded-full shrink-0 overflow-hidden shadow-sm ring-1 ring-white/30"
                style={{ backgroundColor: accentColor, color: '#1D1F20' }}
                aria-hidden="true"
              >
                <BookOpen className="w-4 h-4" strokeWidth={2.2} />
              </span>
            )}
            <span
              className="font-semibold tracking-tight text-[15px] whitespace-nowrap"
              style={{ color: 'var(--text-primary)' }}
            >
              {siteName}
            </span>
          </a>

          {/* Center: Customizable Liquid Glass Nav Links + Sub-Menus */}
          <nav
            aria-label="Primary navigation"
            className="relative z-20 hidden md:flex items-center gap-1 text-sm font-medium"
          >
            {navItems.map((item) => {
              const hasChildren = Boolean(item.children && item.children.length > 0);
              const isOpen = openDropdownId === item.id;

              if (!hasChildren) {
                return (
                  <a
                    key={item.id}
                    href={item.href}
                    target={item.openInNewTab ? '_blank' : undefined}
                    rel={item.openInNewTab ? 'noopener noreferrer' : undefined}
                    className="landing-glass-navlink whitespace-nowrap shrink-0"
                  >
                    {item.label}
                  </a>
                );
              }

              return (
                <div
                  key={item.id}
                  className="relative"
                  onMouseEnter={() => setOpenDropdownId(item.id)}
                  onMouseLeave={() => setOpenDropdownId((prev) => (prev === item.id ? null : prev))}
                >
                  <button
                    type="button"
                    onClick={() => setOpenDropdownId((prev) => (prev === item.id ? null : item.id))}
                    aria-expanded={isOpen}
                    aria-haspopup="menu"
                    className="landing-glass-navlink inline-flex cursor-pointer items-center gap-1 whitespace-nowrap shrink-0"
                  >
                    <span>{item.label}</span>
                    <ChevronDown
                      className={`h-3.5 w-3.5 opacity-75 transition-transform duration-150 ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                      aria-hidden="true"
                    />
                  </button>

                  {isOpen ? (
                    <div
                      role="menu"
                      className="absolute left-1/2 top-full z-50 w-64 -translate-x-1/2 pt-2"
                    >
                      <div className="landing-glass-dropdown rounded-2xl p-2 flex flex-col gap-0.5">
                        <a
                          href={item.href}
                          role="menuitem"
                          target={item.openInNewTab ? '_blank' : undefined}
                          rel={item.openInNewTab ? 'noopener noreferrer' : undefined}
                          onClick={() => setOpenDropdownId(null)}
                          className="flex items-center justify-between rounded-xl px-3 py-2 text-[13px] font-semibold transition-colors hover:bg-orange-500/12"
                          style={{ color: 'var(--text-primary)' }}
                        >
                          <span>{item.label} Overview</span>
                          <ArrowRight className="h-3.5 w-3.5 opacity-70" aria-hidden="true" />
                        </a>
                        <div className="my-1 h-px bg-black/8 dark:bg-white/10" />
                        {item.children?.map((sub) => (
                          <a
                            key={sub.id}
                            href={sub.href}
                            role="menuitem"
                            target={sub.openInNewTab ? '_blank' : undefined}
                            rel={sub.openInNewTab ? 'noopener noreferrer' : undefined}
                            onClick={() => setOpenDropdownId(null)}
                            className="flex flex-col rounded-xl px-3 py-2 transition-colors hover:bg-black/[0.05] dark:hover:bg-white/[0.08]"
                          >
                            <span
                              className="text-[13px] font-medium"
                              style={{ color: 'var(--text-primary)' }}
                            >
                              {sub.label}
                            </span>
                            {sub.description ? (
                              <span
                                className="text-[11px] leading-snug"
                                style={{ color: 'var(--text-muted)' }}
                              >
                                {sub.description}
                              </span>
                            ) : null}
                          </a>
                        ))}
                      </div>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </nav>

          {/* Right: Glass Search + Theme Toggle + Reader Docs Link */}
          <div className="relative z-10 flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setCmdKOpen(true)}
              className="landing-glass-control inline-flex items-center gap-2.5 px-3 py-1.5 rounded-full text-xs font-medium cursor-pointer whitespace-nowrap shrink-0"
            >
              <span className="flex items-center gap-1.5">
                <Search className="w-3.5 h-3.5 shrink-0 opacity-80" aria-hidden="true" />
                <span className="hidden sm:inline opacity-90">Search docs...</span>
              </span>
              <kbd className="font-mono px-1.5 py-0.5 rounded-full text-[10px] border border-black/10 dark:border-white/20 bg-white/40 dark:bg-white/10">
                ⌘K
              </kbd>
            </button>

            <button
              type="button"
              onClick={onToggleTheme}
              data-testid="theme-toggle"
              aria-label="Toggle color theme"
              aria-pressed={theme === 'dark'}
              title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="landing-glass-control w-8 h-8 inline-flex items-center justify-center rounded-full active:scale-95 cursor-pointer shrink-0"
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Moon className="w-4 h-4" aria-hidden="true" />
              )}
            </button>

            <a
              href={links.docs}
              className="hidden sm:inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold shadow-sm transition-transform active:scale-95 whitespace-nowrap shrink-0"
              style={{ backgroundColor: accentColor, color: '#1D1F20' }}
            >
              <BookOpen className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Read Docs</span>
            </a>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((open) => !open)}
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileMenuOpen}
              className="landing-glass-control w-8 h-8 inline-flex md:hidden items-center justify-center rounded-full cursor-pointer shrink-0"
            >
              {mobileMenuOpen ? (
                <X className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Menu className="w-4 h-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <nav
            aria-label="Mobile navigation"
            className="landing-glass-dropdown pointer-events-auto md:hidden max-w-6xl mx-auto mt-2 p-3 rounded-2xl flex flex-col gap-1 text-sm font-medium"
            style={{ color: 'var(--text-primary)' }}
          >
            {navItems.map((item) => {
              const hasChildren = Boolean(item.children && item.children.length > 0);
              const expanded = mobileExpandedId === item.id;
              return (
                <div key={item.id} className="flex flex-col">
                  <div className="flex items-center justify-between">
                    <a
                      href={item.href}
                      target={item.openInNewTab ? '_blank' : undefined}
                      rel={item.openInNewTab ? 'noopener noreferrer' : undefined}
                      onClick={() => setMobileMenuOpen(false)}
                      className="flex-1 px-3 py-2 rounded-xl hover:bg-orange-500/10 transition-colors"
                    >
                      {item.label}
                    </a>
                    {hasChildren ? (
                      <button
                        type="button"
                        onClick={() =>
                          setMobileExpandedId((prev) => (prev === item.id ? null : item.id))
                        }
                        aria-label={`Toggle ${item.label} sub-menu`}
                        aria-expanded={expanded}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg hover:bg-black/5 dark:hover:bg-white/10"
                      >
                        <ChevronDown
                          className={`h-4 w-4 transition-transform ${expanded ? 'rotate-180' : ''}`}
                          aria-hidden="true"
                        />
                      </button>
                    ) : null}
                  </div>
                  {hasChildren && expanded ? (
                    <div className="ml-3 mb-1 flex flex-col gap-0.5 border-l border-black/10 pl-3 dark:border-white/15">
                      {item.children?.map((sub) => (
                        <a
                          key={sub.id}
                          href={sub.href}
                          target={sub.openInNewTab ? '_blank' : undefined}
                          rel={sub.openInNewTab ? 'noopener noreferrer' : undefined}
                          onClick={() => setMobileMenuOpen(false)}
                          className="rounded-lg px-2.5 py-1.5 text-[13px] hover:bg-orange-500/10"
                          style={{ color: 'var(--text-secondary)' }}
                        >
                          {sub.label}
                        </a>
                      ))}
                    </div>
                  ) : null}
                </div>
              );
            })}
            <div className="mt-1 pt-2 border-t border-black/10 dark:border-white/10">
              <a
                href={links.docs}
                onClick={() => setMobileMenuOpen(false)}
                className="flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold"
                style={{ backgroundColor: accentColor, color: '#1D1F20' }}
              >
                <BookOpen className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Read Documentation</span>
              </a>
            </div>
          </nav>
        )}
      </header>

      <main className="relative overflow-hidden">
        <div className="absolute inset-0 landing-hero-glow pointer-events-none" />
        <div className="absolute inset-0 landing-grid-backdrop pointer-events-none opacity-60" />

        {/* Hero Section */}
        <section className="relative max-w-6xl mx-auto px-6 pt-20 pb-16 flex flex-col items-center text-center gap-6">
          <div
            className="landing-shimmer-pill inline-flex items-center gap-2 px-3.5 py-1 rounded-full border text-xs font-medium"
            style={{
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          >
            <span>GitHub-Native MDX Documentation CMS &amp; Reader · v2.0</span>
          </div>

          <h1
            className="max-w-3xl text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight leading-tight text-balance"
            style={{ color: 'var(--text-primary)' }}
          >
            Write, organize, and ship docs directly from GitHub.
          </h1>

          <p
            className="max-w-2xl text-base sm:text-lg leading-relaxed"
            style={{ color: 'var(--text-secondary)' }}
          >
            Explore fast, structured technical documentation with instant search, clean MDX guides,
            light and dark reading modes, and organized{' '}
            <span
              className="font-mono text-xs px-1.5 py-0.5 rounded border"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-surface)',
              }}
            >
              sidebar.json
            </span>{' '}
            navigation.
          </p>

          <div className="flex flex-wrap items-center justify-center gap-3.5 pt-3">
            <a
              href={links.docs}
              className="inline-flex items-center gap-2.5 px-8 py-4 rounded-2xl text-base font-bold shadow-xl transition-all hover:brightness-105 hover:-translate-y-0.5 active:scale-[0.98] whitespace-nowrap"
              style={{ backgroundColor: accentColor, color: '#1D1F20' }}
            >
              <BookOpen className="w-5 h-5 shrink-0" aria-hidden="true" />
              <span>Read Documentation</span>
              <ArrowRight className="w-5 h-5 shrink-0" aria-hidden="true" />
            </a>

            <a
              href={`${links.docs}/getting-started/quickstart`}
              className="inline-flex items-center gap-2 px-6 py-4 rounded-2xl border text-sm font-semibold transition-colors hover:border-zinc-500 whitespace-nowrap"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              <span>Quickstart Guide</span>
            </a>

            <button
              type="button"
              onClick={() => copyCli('npx create-drafting-docs@latest')}
              className="inline-flex items-center gap-2.5 px-4 py-4 rounded-2xl border text-xs sm:text-sm font-mono transition-colors hover:border-zinc-500 cursor-pointer whitespace-nowrap"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              <span>npx create-drafting-docs@latest</span>
              <Copy
                className="w-3.5 h-3.5 shrink-0"
                style={{ color: 'var(--text-secondary)' }}
                aria-hidden="true"
              />
            </button>
          </div>

          {/* Interactive Hero Preview Window */}
          <div
            id="preview"
            className="w-full mt-10 rounded-xl border overflow-hidden shadow-2xl text-left"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            {/* Window Chrome & Tabs */}
            <div
              className="px-4 py-2.5 border-b flex flex-wrap items-center justify-between gap-3"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-surface-elevated)',
              }}
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-3 h-3 rounded-full bg-red-500/80 shrink-0" />
                <span className="w-3 h-3 rounded-full bg-amber-500/80 shrink-0" />
                <span className="w-3 h-3 rounded-full bg-emerald-500/80 shrink-0" />
                <span
                  className="ml-3 font-mono text-xs truncate"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {activePreviewDoc.urlPath}
                </span>
              </div>
              <div
                className="flex items-center gap-1 p-0.5 rounded-lg border shrink-0"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-page)',
                }}
              >
                {(
                  [
                    { id: 'docs', label: 'Live Docs' },
                    { id: 'mdx', label: 'Source .mdx' },
                    { id: 'sidebar', label: 'sidebar.json' },
                  ] as const
                ).map((tab) => {
                  const active = previewTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setPreviewTab(tab.id)}
                      className="px-2.5 py-1 rounded text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
                      style={
                        active
                          ? { backgroundColor: '#f38020', color: '#1D1F20' }
                          : { backgroundColor: 'transparent', color: 'var(--text-secondary)' }
                      }
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Live Docs 3-Pane Mockup */}
            {previewTab === 'docs' && (
              <div className="grid grid-cols-1 md:grid-cols-12 min-h-[340px]">
                {/* Left Sidebar Tree */}
                <div
                  className="md:col-span-3 p-3.5 border-b md:border-b-0 md:border-r flex flex-col gap-2 text-xs"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  <div
                    className="flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-md border"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      backgroundColor: 'var(--bg-page)',
                    }}
                  >
                    <span
                      className="flex items-center gap-1.5 min-w-0 font-mono text-[11px]"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      <GitHubIcon className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{previewRepo}</span>
                    </span>
                    <span
                      className="font-mono text-[10px] shrink-0"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {previewBranch}
                    </span>
                  </div>

                  {/* Folder: getting-started/ */}
                  <div>
                    <button
                      type="button"
                      onClick={() => toggleFolder('getting-started')}
                      className="w-full flex items-center justify-between gap-1.5 px-2 py-1 rounded hover:bg-black/5 dark:hover:bg-white/5 font-mono text-[11px] cursor-pointer"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      <span className="flex items-center gap-1.5 min-w-0">
                        {openFolders['getting-started'] ? (
                          <FolderOpen
                            className="w-3.5 h-3.5 shrink-0"
                            style={{ color: '#f38020' }}
                            aria-hidden="true"
                          />
                        ) : (
                          <Folder
                            className="w-3.5 h-3.5 shrink-0"
                            style={{ color: 'var(--text-muted)' }}
                            aria-hidden="true"
                          />
                        )}
                        <span className="truncate">getting-started/</span>
                      </span>
                      <ChevronRight
                        className={`w-3.5 h-3.5 shrink-0 transition-transform ${
                          openFolders['getting-started'] ? 'rotate-90' : ''
                        }`}
                        style={{ color: 'var(--text-muted)' }}
                        aria-hidden="true"
                      />
                    </button>
                    {openFolders['getting-started'] && (
                      <div
                        className="pl-3.5 ml-2 border-l flex flex-col gap-0.5 mt-0.5 font-mono text-[11px]"
                        style={{
                          borderColor: 'var(--border-subtle)',
                          color: 'var(--text-secondary)',
                        }}
                      >
                        {(['introduction.mdx', 'quickstart.mdx'] as const).map((fileId) => {
                          const isActive = activeDocId === fileId;
                          return (
                            <button
                              key={fileId}
                              type="button"
                              onClick={() => selectPreviewDoc(fileId)}
                              className="w-full flex items-center gap-1.5 px-2 py-1 rounded text-left cursor-pointer transition-colors hover:bg-orange-500/10"
                              style={
                                isActive
                                  ? {
                                      backgroundColor: 'rgba(243, 128, 32, 0.14)',
                                      color: '#f38020',
                                      fontWeight: 500,
                                    }
                                  : { color: 'var(--text-secondary)' }
                              }
                            >
                              <span>{fileId}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Folder: authentication/ */}
                  <div>
                    <button
                      type="button"
                      onClick={() => toggleFolder('authentication')}
                      className="w-full flex items-center justify-between gap-1.5 px-2 py-1 rounded hover:bg-black/5 dark:hover:bg-white/5 font-mono text-[11px] cursor-pointer"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      <span className="flex items-center gap-1.5 min-w-0">
                        {openFolders.authentication ? (
                          <FolderOpen
                            className="w-3.5 h-3.5 shrink-0"
                            style={{ color: '#f38020' }}
                            aria-hidden="true"
                          />
                        ) : (
                          <Folder
                            className="w-3.5 h-3.5 shrink-0"
                            style={{ color: 'var(--text-muted)' }}
                            aria-hidden="true"
                          />
                        )}
                        <span className="truncate">authentication/</span>
                      </span>
                      <ChevronRight
                        className={`w-3.5 h-3.5 shrink-0 transition-transform ${
                          openFolders.authentication ? 'rotate-90' : ''
                        }`}
                        style={{ color: 'var(--text-muted)' }}
                        aria-hidden="true"
                      />
                    </button>
                    {openFolders.authentication && (
                      <div
                        className="pl-3.5 ml-2 border-l flex flex-col gap-0.5 mt-0.5 font-mono text-[11px]"
                        style={{ borderColor: 'var(--border-subtle)' }}
                      >
                        {(['oauth-pkce.mdx', 'api-keys.mdx'] as const).map((fileId) => {
                          const isActive = activeDocId === fileId;
                          return (
                            <button
                              key={fileId}
                              type="button"
                              onClick={() => selectPreviewDoc(fileId)}
                              className="w-full flex items-center gap-1.5 px-2 py-1 rounded text-left cursor-pointer transition-colors hover:bg-orange-500/10"
                              style={
                                isActive
                                  ? {
                                      backgroundColor: 'rgba(243, 128, 32, 0.14)',
                                      color: '#f38020',
                                      fontWeight: 500,
                                    }
                                  : { color: 'var(--text-secondary)' }
                              }
                            >
                              <span>{fileId}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Folder: api/ */}
                  <div>
                    <button
                      type="button"
                      onClick={() => toggleFolder('api')}
                      className="w-full flex items-center justify-between gap-1.5 px-2 py-1 rounded hover:bg-black/5 dark:hover:bg-white/5 font-mono text-[11px] cursor-pointer"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      <span className="flex items-center gap-1.5 min-w-0">
                        {openFolders.api ? (
                          <FolderOpen
                            className="w-3.5 h-3.5 shrink-0"
                            style={{ color: '#f38020' }}
                            aria-hidden="true"
                          />
                        ) : (
                          <Folder
                            className="w-3.5 h-3.5 shrink-0"
                            style={{ color: 'var(--text-muted)' }}
                            aria-hidden="true"
                          />
                        )}
                        <span className="truncate">api/</span>
                      </span>
                      <ChevronRight
                        className={`w-3.5 h-3.5 shrink-0 transition-transform ${
                          openFolders.api ? 'rotate-90' : ''
                        }`}
                        style={{ color: 'var(--text-muted)' }}
                        aria-hidden="true"
                      />
                    </button>
                    {openFolders.api && (
                      <div
                        className="pl-3.5 ml-2 border-l flex flex-col gap-0.5 mt-0.5 font-mono text-[11px]"
                        style={{
                          borderColor: 'var(--border-subtle)',
                          color: 'var(--text-secondary)',
                        }}
                      >
                        {(['webhooks.mdx', 'rate-limits.md'] as const).map((fileId) => {
                          const isActive = activeDocId === fileId;
                          return (
                            <button
                              key={fileId}
                              type="button"
                              onClick={() => selectPreviewDoc(fileId)}
                              className="w-full flex items-center gap-1.5 px-2 py-1 rounded text-left cursor-pointer transition-colors hover:bg-orange-500/10"
                              style={
                                isActive
                                  ? {
                                      backgroundColor: 'rgba(243, 128, 32, 0.14)',
                                      color: '#f38020',
                                      fontWeight: 500,
                                    }
                                  : { color: 'var(--text-secondary)' }
                              }
                            >
                              <span>{fileId}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>

                {/* Center Markdown Content */}
                <div className="md:col-span-6 p-6 flex flex-col gap-4">
                  <div
                    className="flex items-center justify-between gap-2 text-xs font-mono"
                    style={{ color: '#10b981' }}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="truncate">{activePreviewDoc.breadcrumb[0]}</span>
                      <span>/</span>
                      <span className="truncate">{activePreviewDoc.breadcrumb[1]}</span>
                    </div>
                    <a
                      href={links.docs}
                      className="inline-flex items-center gap-1 shrink-0 underline decoration-emerald-500/50 hover:opacity-80"
                    >
                      <span>Open reader</span>
                      <ArrowUpRight className="w-3 h-3" aria-hidden="true" />
                    </a>
                  </div>
                  <h2
                    className="text-xl font-bold tracking-tight"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    {activePreviewDoc.title}
                  </h2>
                  <p
                    className="text-sm leading-relaxed"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    {activePreviewDoc.description}
                  </p>
                  <div
                    className="rounded-lg border p-4 font-mono text-xs overflow-x-auto"
                    style={{
                      backgroundColor: 'var(--code-bg)',
                      borderColor: 'var(--border-subtle)',
                    }}
                  >
                    <div
                      className="flex items-center justify-between gap-2 pb-2 mb-2 border-b text-[11px]"
                      style={{
                        borderColor: 'var(--border-subtle)',
                        color: 'var(--text-muted)',
                      }}
                    >
                      <span className="truncate">{activePreviewDoc.codeTitle}</span>
                      <div className="flex items-center gap-2 shrink-0">
                        <span>{activePreviewDoc.codeLang}</span>
                        <button
                          type="button"
                          onClick={() =>
                            copyCli(
                              activePreviewDoc.codeText,
                              `Copied ${activePreviewDoc.codeTitle}`
                            )
                          }
                          aria-label="Copy snippet"
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border hover:border-orange-500 cursor-pointer transition-colors"
                          style={{
                            borderColor: 'var(--border-subtle)',
                            color: 'var(--text-secondary)',
                          }}
                        >
                          <Copy className="w-3 h-3" aria-hidden="true" />
                          <span>Copy</span>
                        </button>
                      </div>
                    </div>
                    <pre style={{ color: 'var(--text-primary)' }}>{activePreviewDoc.codeText}</pre>
                  </div>
                  {activeTocEntry && (
                    <div
                      className="rounded-lg border px-3.5 py-2.5 text-xs leading-relaxed"
                      style={{
                        borderColor: 'rgba(243, 128, 32, 0.35)',
                        backgroundColor: 'rgba(243, 128, 32, 0.06)',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      <strong style={{ color: 'var(--text-primary)' }}>
                        {activeTocEntry.label}:
                      </strong>{' '}
                      {activeTocEntry.note}
                    </div>
                  )}
                </div>

                {/* Right "On This Page" TOC */}
                <div
                  className="hidden md:flex md:col-span-3 p-4 border-l flex-col gap-2 text-xs"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  <span
                    className="font-semibold text-[11px] uppercase tracking-wider mb-0.5"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    On This Page
                  </span>
                  {activePreviewDoc.toc.map((heading, idx) => {
                    const active = idx === activeTocIndex;
                    return (
                      <button
                        key={heading.label}
                        type="button"
                        onClick={() => setActiveTocIndex(idx)}
                        className="pl-2.5 border-l-2 text-left py-0.5 cursor-pointer transition-colors hover:opacity-100"
                        style={
                          active
                            ? {
                                borderColor: '#f38020',
                                color: 'var(--text-primary)',
                                fontWeight: 600,
                              }
                            : {
                                borderColor: 'transparent',
                                color: 'var(--text-secondary)',
                              }
                        }
                      >
                        {heading.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Source .mdx Tab */}
            {previewTab === 'mdx' && (
              <div
                className="p-6 font-mono text-xs min-h-[340px]"
                style={{ backgroundColor: 'var(--code-bg)', color: 'var(--text-secondary)' }}
              >
                <div
                  className="flex items-center justify-between gap-2 pb-3 mb-3 border-b"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  <span style={{ color: 'var(--text-muted)' }}>
                    content/docs/{activePreviewDoc.folder}/{activePreviewDoc.file}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      copyCli(activePreviewDoc.mdxSource, `Copied ${activePreviewDoc.file}`)
                    }
                    className="inline-flex items-center gap-1 px-2 py-1 rounded border text-[11px] hover:border-orange-500 cursor-pointer transition-colors"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    <Copy className="w-3 h-3" aria-hidden="true" />
                    <span>Copy MDX</span>
                  </button>
                </div>
                <pre className="overflow-x-auto leading-relaxed">{activePreviewDoc.mdxSource}</pre>
              </div>
            )}

            {/* sidebar.json Tab */}
            {previewTab === 'sidebar' && (
              <div
                className="p-6 font-mono text-xs min-h-[340px]"
                style={{ backgroundColor: 'var(--code-bg)', color: 'var(--text-secondary)' }}
              >
                <div
                  className="flex items-center justify-between gap-2 pb-3 mb-3 border-b"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  <span style={{ color: 'var(--text-muted)' }}>content/sidebar.json</span>
                  <button
                    type="button"
                    onClick={() => copyCli(SIDEBAR_JSON_PREVIEW, 'Copied sidebar.json')}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded border text-[11px] hover:border-orange-500 cursor-pointer transition-colors"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    <Copy className="w-3 h-3" aria-hidden="true" />
                    <span>Copy JSON</span>
                  </button>
                </div>
                <pre className="overflow-x-auto leading-relaxed">{SIDEBAR_JSON_PREVIEW}</pre>
              </div>
            )}
          </div>
        </section>

        {/* Project Modules Bento Grid */}
        <section
          id="features"
          data-reveal
          className="relative max-w-6xl mx-auto px-6 py-20 flex flex-col gap-10"
        >
          <div className="flex flex-col gap-3 text-center items-center">
            <span
              className="font-mono text-xs uppercase tracking-widest"
              style={{ color: '#10b981' }}
            >
              Complete Platform Architecture
            </span>
            <h2
              className="text-3xl sm:text-4xl font-bold tracking-tight"
              style={{ color: 'var(--text-primary)' }}
            >
              Every module of the Drafting ecosystem.
            </h2>
            <p
              className="max-w-2xl text-sm sm:text-base"
              style={{ color: 'var(--text-secondary)' }}
            >
              Built as a unified GitHub-native workspace—from drafting MDX pages and
              organizing folders to managing{' '}
              <span className="font-mono text-xs">sidebar.json</span> and tracking reader
              analytics.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {/* 1. Modern MDX Page Editor */}
            <a
              href={`${links.docs}/guides/authoring-mdx`}
              className="landing-surface-card landing-bento-card rounded-xl p-6 flex flex-col justify-between gap-5"
            >
              <div
                className="rounded-lg border p-3 flex flex-col gap-2 text-xs"
                style={{
                  backgroundColor: 'var(--code-bg)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <div
                  className="flex items-center justify-between pb-1.5 border-b"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-muted)',
                  }}
                >
                  <span className="font-mono">oauth-pkce.mdx</span>
                  <span
                    className="px-1.5 py-0.5 rounded text-[10px] font-medium"
                    style={{
                      backgroundColor: 'rgba(16,185,129,0.15)',
                      color: '#10b981',
                    }}
                  >
                    Live Preview
                  </span>
                </div>
                <div
                  className="flex items-center justify-between text-[11px]"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  <span>Post Settings Drawer</span>
                  <span className="font-mono" style={{ color: '#f38020' }}>
                    YAML + Git
                  </span>
                </div>
              </div>
              <div>
                <div className="flex items-center justify-between">
                  <h3
                    className="text-base font-semibold"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    MDX Page Editor
                  </h3>
                  <ArrowUpRight
                    className="w-4 h-4 shrink-0"
                    style={{ color: 'var(--text-muted)' }}
                    aria-hidden="true"
                  />
                </div>
                <p
                  className="text-sm mt-1"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Split-pane writing with Live Preview toggle, Title &amp; Description
                  fields, inline folder creation, and collapsible Post Settings.
                </p>
              </div>
            </a>

            {/* 2. Visual Sidebar Builder */}
            <a
              href={`${links.docs}/guides/navigation-sidebar`}
              className="landing-surface-card landing-bento-card rounded-xl p-6 flex flex-col justify-between gap-5"
            >
              <div
                className="rounded-lg border p-3 flex flex-col gap-1.5 font-mono text-xs"
                style={{
                  backgroundColor: 'var(--code-bg)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-secondary)',
                }}
              >
                <div
                  className="flex items-center justify-between px-2 py-1 rounded"
                  style={{
                    backgroundColor: 'rgba(243,128,32,0.12)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <span className="flex items-center gap-1.5">
                    <GripVertical
                      className="w-3.5 h-3.5 shrink-0"
                      style={{ color: '#f38020' }}
                      aria-hidden="true"
                    />
                    Getting Started
                  </span>
                  <Pin
                    className="w-3.5 h-3.5 shrink-0"
                    style={{ color: '#f38020' }}
                    aria-hidden="true"
                  />
                </div>
                <div className="flex items-center justify-between px-2 py-1 rounded">
                  <span className="flex items-center gap-1.5">
                    <GripVertical className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    API Reference
                  </span>
                  <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                    sidebar.json
                  </span>
                </div>
              </div>
              <div>
                <div className="flex items-center justify-between">
                  <h3
                    className="text-base font-semibold"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    Visual Sidebar Builder
                  </h3>
                  <ArrowUpRight
                    className="w-4 h-4 shrink-0"
                    style={{ color: 'var(--text-muted)' }}
                    aria-hidden="true"
                  />
                </div>
                <p
                  className="text-sm mt-1"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Drag-and-drop ordering, pin &amp; sort controls that sync directly to{' '}
                  <span className="font-mono text-xs">sidebar.json</span> without manual
                  JSON editing.
                </p>
              </div>
            </a>

            {/* 3. Color-Coded Folders & Drafting */}
            <a
              href={`${links.docs}/getting-started/project-structure`}
              className="landing-surface-card landing-bento-card rounded-xl p-6 flex flex-col justify-between gap-5"
            >
              <div className="flex flex-col gap-2 py-1 text-xs">
                <div
                  className="flex items-center justify-between px-3 py-2 rounded-lg border"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: 'var(--code-bg)',
                  }}
                >
                  <span
                    className="flex items-center gap-2 font-medium"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: '#f38020' }}
                    />
                    Drafting (WIP)
                  </span>
                  <span
                    className="font-mono text-[10px]"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    4 drafts
                  </span>
                </div>
                <div
                  className="flex items-center justify-between px-3 py-2 rounded-lg border"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: 'var(--code-bg)',
                  }}
                >
                  <span
                    className="flex items-center gap-2 font-medium"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: '#10b981' }}
                    />
                    Authentication
                  </span>
                  <span
                    className="font-mono text-[10px]"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    6 docs
                  </span>
                </div>
              </div>
              <div>
                <div className="flex items-center justify-between">
                  <h3
                    className="text-base font-semibold"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    Folders &amp; Drafting
                  </h3>
                  <ArrowUpRight
                    className="w-4 h-4 shrink-0"
                    style={{ color: 'var(--text-muted)' }}
                    aria-hidden="true"
                  />
                </div>
                <p
                  className="text-sm mt-1"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Dedicated Drafting folder for unpublished posts plus custom folder
                  colors to highlight priority documentation sections.
                </p>
              </div>
            </a>

            {/* 4. GitHub Repo Sync & Commits */}
            <a
              href={`${links.docs}/guides/github-sync`}
              className="landing-surface-card landing-bento-card rounded-xl p-6 flex flex-col justify-between gap-5"
            >
              <div
                className="rounded-lg border p-3 font-mono text-xs flex flex-col gap-1.5"
                style={{
                  backgroundColor: 'var(--code-bg)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <div className="flex items-center justify-between">
                  <span style={{ color: '#10b981' }}>feat(docs):</span>
                  <span style={{ color: 'var(--text-muted)' }}>2m ago</span>
                </div>
                <div style={{ color: 'var(--text-primary)' }}>
                  Update oauth-pkce.mdx &amp; sidebar.json
                </div>
                <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                  PR #42 · Merged to main
                </div>
              </div>
              <div>
                <div className="flex items-center justify-between">
                  <h3
                    className="text-base font-semibold"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    GitHub Sync &amp; Commits
                  </h3>
                  <ArrowUpRight
                    className="w-4 h-4 shrink-0"
                    style={{ color: 'var(--text-muted)' }}
                    aria-hidden="true"
                  />
                </div>
                <p
                  className="text-sm mt-1"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Zero-database storage via GitHub Contents API. Every publish creates a
                  clean commit or Pull Request with full diff history.
                </p>
              </div>
            </a>

            {/* 5. Documents & Repo Media */}
            <a
              href={`${links.docs}/api-reference/documents-api`}
              className="landing-surface-card landing-bento-card rounded-xl p-6 flex flex-col justify-between gap-5"
            >
              <div className="flex items-center gap-2.5 py-3 flex-wrap">
                <span
                  className="px-2.5 py-1 rounded border font-mono text-xs"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: 'var(--code-bg)',
                  }}
                >
                  Documents
                </span>
                <span
                  className="px-2.5 py-1 rounded border font-mono text-xs"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: 'var(--code-bg)',
                  }}
                >
                  Repo Media
                </span>
                <span
                  className="px-2.5 py-1 rounded border font-mono text-xs"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: 'var(--code-bg)',
                  }}
                >
                  ⌘K Search
                </span>
              </div>
              <div>
                <div className="flex items-center justify-between">
                  <h3
                    className="text-base font-semibold"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    Documents &amp; Repo Media
                  </h3>
                  <ArrowUpRight
                    className="w-4 h-4 shrink-0"
                    style={{ color: 'var(--text-muted)' }}
                    aria-hidden="true"
                  />
                </div>
                <p
                  className="text-sm mt-1"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Filter Published vs. Draft pages in one table and manage repository
                  images with one-click MDX embed snippets.
                </p>
              </div>
            </a>

            {/* 6. Docs Analytics & Theme Settings */}
            <a
              href={`${links.docs}/guides/custom-themes`}
              className="landing-surface-card landing-bento-card rounded-xl p-6 flex flex-col justify-between gap-5"
            >
              <div
                className="flex items-center justify-between px-3 py-3 rounded-lg border"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--code-bg)',
                }}
              >
                <div className="flex flex-col">
                  <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    30-Day Views
                  </span>
                  <span
                    className="text-lg font-extrabold font-mono tabular-nums"
                    style={{ color: '#10b981' }}
                  >
                    48.2k
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span
                    className="w-4 h-4 rounded-full"
                    style={{ backgroundColor: '#f38020' }}
                  />
                  <span
                    className="w-4 h-4 rounded-full"
                    style={{ backgroundColor: '#10b981' }}
                  />
                  <span
                    className="w-4 h-4 rounded-full border"
                    style={{
                      backgroundColor: '#ffffff',
                      borderColor: 'var(--border-subtle)',
                    }}
                  />
                </div>
              </div>
              <div>
                <div className="flex items-center justify-between">
                  <h3
                    className="text-base font-semibold"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    Analytics &amp; Theme Settings
                  </h3>
                  <ArrowUpRight
                    className="w-4 h-4 shrink-0"
                    style={{ color: 'var(--text-muted)' }}
                    aria-hidden="true"
                  />
                </div>
                <p
                  className="text-sm mt-1"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Monitor top docs and search queries, and customize Light/Dark tokens,
                  branding, and SEO metadata.
                </p>
              </div>
            </a>
          </div>
        </section>

        {/* End-to-End Project Workflow & CLI */}
        <section
          id="workflow"
          data-reveal
          className="relative max-w-6xl mx-auto px-6 py-20 grid grid-cols-1 lg:grid-cols-2 gap-12 items-center"
        >
          <div className="flex flex-col gap-5">
            <span
              className="font-mono text-xs uppercase tracking-widest"
              style={{ color: '#f38020' }}
            >
              3-Step Project Workflow
            </span>
            <h2
              className="text-3xl font-bold tracking-tight"
              style={{ color: 'var(--text-primary)' }}
            >
              From GitHub repo to live docs in 3 steps.
            </h2>
            <p
              className="text-base leading-relaxed"
              style={{ color: 'var(--text-secondary)' }}
            >
              Every screen in Drafting connects to your repository—no external database,
              no manual JSON hacking, and full Git version control.
            </p>
            <div
              className="flex flex-col gap-3.5 text-sm"
              style={{ color: 'var(--text-secondary)' }}
            >
              <div className="flex items-start gap-3">
                <span
                  className="font-mono text-xs px-2 py-0.5 rounded font-semibold shrink-0 mt-0.5"
                  style={{
                    backgroundColor: 'rgba(243,128,32,0.15)',
                    color: '#f38020',
                  }}
                >
                  01
                </span>
                <div>
                  <strong style={{ color: 'var(--text-primary)' }}>
                    Connect GitHub &amp; Storage
                  </strong>{' '}
                  — Start with the{' '}
                  <a
                    href={`${links.docs}/getting-started/installation`}
                    className="underline decoration-orange-500/50 hover:opacity-80"
                  >
                    Installation Guide
                  </a>{' '}
                  and sync your <span className="font-mono text-xs">main</span> branch using{' '}
                  <a
                    href={`${links.docs}/guides/github-sync`}
                    className="underline decoration-orange-500/50 hover:opacity-80"
                  >
                    GitHub Sync
                  </a>
                  .
                </div>
              </div>
              <div className="flex items-start gap-3">
                <span
                  className="font-mono text-xs px-2 py-0.5 rounded font-semibold shrink-0 mt-0.5"
                  style={{
                    backgroundColor: 'rgba(16,185,129,0.15)',
                    color: '#10b981',
                  }}
                >
                  02
                </span>
                <div>
                  <strong style={{ color: 'var(--text-primary)' }}>
                    Draft, Color-Code &amp; Order
                  </strong>{' '}
                  — Learn{' '}
                  <a
                    href={`${links.docs}/guides/authoring-mdx`}
                    className="underline decoration-emerald-500/50 hover:opacity-80"
                  >
                    MDX Authoring
                  </a>
                  , review the{' '}
                  <a
                    href={`${links.docs}/getting-started/project-structure`}
                    className="underline decoration-emerald-500/50 hover:opacity-80"
                  >
                    Project Structure
                  </a>
                  , and organize <span className="font-mono text-xs">sidebar.json</span>{' '}
                  navigation cleanly.
                </div>
              </div>
              <div className="flex items-start gap-3">
                <span
                  className="font-mono text-xs px-2 py-0.5 rounded font-semibold shrink-0 mt-0.5"
                  style={{
                    backgroundColor: 'rgba(59,130,246,0.15)',
                    color: '#60a5fa',
                  }}
                >
                  03
                </span>
                <div>
                  <strong style={{ color: 'var(--text-primary)' }}>
                    Read, Search &amp; Integrate
                  </strong>{' '}
                  — Explore the{' '}
                  <a
                    href={`${links.docs}/api-reference/authentication`}
                    className="underline decoration-blue-500/50 hover:opacity-80"
                  >
                    API Reference
                  </a>{' '}
                  alongside the{' '}
                  <a
                    href={links.docs}
                    className="underline decoration-blue-500/50 hover:opacity-80"
                  >
                    Docs Reader
                  </a>{' '}
                  and{' '}
                  <a
                    href={`${links.docs}/api-reference/analytics-api`}
                    className="underline decoration-blue-500/50 hover:opacity-80"
                  >
                    Analytics API
                  </a>
                  .
                </div>
              </div>
            </div>
          </div>

          {/* Interactive Terminal */}
          <div
            className="rounded-xl border overflow-hidden shadow-xl"
            style={{
              backgroundColor: 'var(--code-bg)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <div
              className="px-4 py-2.5 border-b flex items-center justify-between"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-surface-elevated)',
              }}
            >
              <div className="flex items-center gap-1.5">
                {(['npm', 'pnpm', 'bun'] as const).map((pkg) => {
                  const active = pkgManager === pkg;
                  return (
                    <button
                      key={pkg}
                      type="button"
                      onClick={() => setPkgManager(pkg)}
                      className={`px-2.5 py-1 rounded text-xs font-mono cursor-pointer transition-colors ${
                        active ? 'font-semibold' : ''
                      }`}
                      style={
                        active
                          ? { backgroundColor: '#f38020', color: '#1D1F20' }
                          : { backgroundColor: 'transparent', color: 'var(--text-secondary)' }
                      }
                    >
                      {pkg}
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={() => copyCli(currentPkgCmd)}
                className="inline-flex items-center gap-1 text-xs font-mono hover:opacity-80 cursor-pointer"
                style={{ color: 'var(--text-secondary)' }}
              >
                <Copy className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Copy</span>
              </button>
            </div>
            <div
              className="p-5 font-mono text-xs leading-loose"
              style={{ color: 'var(--text-primary)' }}
            >
              <div>
                <span style={{ color: '#10b981' }}>$</span> {currentPkgCmd}
              </div>
              <div style={{ color: 'var(--text-muted)' }}>
                ✔ Created Next.js App Router + MDX pipeline
              </div>
              <div style={{ color: 'var(--text-muted)' }}>
                ✔ Initialized sidebar.json &amp; Drafting/ folder
              </div>
              <div style={{ color: 'var(--text-muted)' }}>
                ✔ Connected fast MDX Reader &amp; instant search
              </div>
              <div style={{ color: '#10b981' }}>
                ✔ Ready! Run `cd my-docs &amp;&amp; npm run dev`
              </div>
            </div>
          </div>
        </section>

        {/* Project Launchpad CTA */}
        <section id="community" data-reveal className="relative max-w-6xl mx-auto px-6 py-16">
          <div className="landing-surface-card rounded-2xl p-10 flex flex-col md:flex-row items-center justify-between gap-8">
            <div className="flex flex-col gap-3">
              <h2
                className="text-2xl sm:text-3xl font-bold tracking-tight"
                style={{ color: 'var(--text-primary)' }}
              >
                Ready to dive into the docs?
              </h2>
              <p
                className="text-sm sm:text-base max-w-xl"
                style={{ color: 'var(--text-secondary)' }}
              >
                Start with the Getting Started guide, browse MDX tutorials, or search the full API
                reference in seconds.
              </p>
              <div className="flex flex-wrap items-center gap-6 pt-2">
                <div className="flex items-center gap-2 font-mono text-sm">
                  <span style={{ color: '#f38020' }}>●</span>{' '}
                  <strong className="tabular-nums">{Math.max(searchDocs.length, 16)}</strong>{' '}
                  <span style={{ color: 'var(--text-secondary)' }}>Documentation Pages</span>
                </div>
                <div className="flex items-center gap-2 font-mono text-sm">
                  <span style={{ color: '#10b981' }}>●</span>{' '}
                  <strong>Instant Search</strong>{' '}
                  <span style={{ color: 'var(--text-secondary)' }}>Cached in Browser</span>
                </div>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <a
                href={`${links.docs}/getting-started/quickstart`}
                className="inline-flex items-center gap-2 px-5 py-3.5 rounded-2xl border text-sm font-semibold transition-colors hover:border-zinc-500 whitespace-nowrap"
                style={{
                  backgroundColor: 'var(--bg-page)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              >
                <span>Quickstart Guide</span>
              </a>
              <a
                href={links.docs}
                className="inline-flex items-center gap-2.5 px-8 py-4 rounded-2xl text-base font-bold shadow-xl transition-all hover:brightness-105 hover:-translate-y-0.5 active:scale-[0.98] whitespace-nowrap"
                style={{ backgroundColor: accentColor, color: '#1D1F20' }}
              >
                <BookOpen className="w-5 h-5 shrink-0" aria-hidden="true" />
                <span>Open Documentation</span>
                <Rocket className="w-4 h-4 shrink-0" aria-hidden="true" />
              </a>
            </div>
          </div>
        </section>
      </main>

      {/* 4-Column Project Footer */}
      <footer
        className="border-t mt-12 pb-24"
        style={{
          borderColor: 'var(--border-subtle)',
          backgroundColor: 'var(--bg-page)',
        }}
      >
        <div className="max-w-6xl mx-auto px-6 py-12 grid grid-cols-2 md:grid-cols-4 gap-8 text-sm">
          <div className="flex flex-col gap-2.5">
            <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
              Documentation
            </span>
            <a
              href={links.docs}
              className="hover:opacity-80 transition-opacity"
              style={{ color: 'var(--text-secondary)' }}
            >
              Docs Home
            </a>
            <a
              href={`${links.docs}/getting-started/introduction`}
              className="hover:opacity-80 transition-opacity"
              style={{ color: 'var(--text-secondary)' }}
            >
              Introduction
            </a>
            <a
              href={`${links.docs}/getting-started/quickstart`}
              className="hover:opacity-80 transition-opacity"
              style={{ color: 'var(--text-secondary)' }}
            >
              Quickstart Guide
            </a>
          </div>
          <div className="flex flex-col gap-2.5">
            <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
              Guides
            </span>
            <a
              href={`${links.docs}/guides/authoring-mdx`}
              className="hover:opacity-80 transition-opacity"
              style={{ color: 'var(--text-secondary)' }}
            >
              Authoring MDX
            </a>
            <a
              href={`${links.docs}/guides/navigation-sidebar`}
              className="hover:opacity-80 transition-opacity"
              style={{ color: 'var(--text-secondary)' }}
            >
              Sidebar Navigation
            </a>
            <a
              href={`${links.docs}/guides/custom-themes`}
              className="hover:opacity-80 transition-opacity"
              style={{ color: 'var(--text-secondary)' }}
            >
              Custom Themes
            </a>
          </div>
          <div className="flex flex-col gap-2.5">
            <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
              API Reference
            </span>
            <a
              href={`${links.docs}/api-reference/authentication`}
              className="hover:opacity-80 transition-opacity"
              style={{ color: 'var(--text-secondary)' }}
            >
              Authentication
            </a>
            <a
              href={`${links.docs}/api-reference/documents-api`}
              className="hover:opacity-80 transition-opacity"
              style={{ color: 'var(--text-secondary)' }}
            >
              Documents API
            </a>
            <a
              href={`${links.docs}/api-reference/analytics-api`}
              className="hover:opacity-80 transition-opacity"
              style={{ color: 'var(--text-secondary)' }}
            >
              Analytics API
            </a>
          </div>
          <div className="flex flex-col gap-2.5">
            <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
              Resources
            </span>
            <a
              href={`${links.docs}/sdk-cli/cli-overview`}
              className="hover:opacity-80 transition-opacity"
              style={{ color: 'var(--text-secondary)' }}
            >
              CLI Overview
            </a>
            <a
              href={`${links.docs}/changelog/v2-0-release`}
              className="hover:opacity-80 transition-opacity"
              style={{ color: 'var(--text-secondary)' }}
            >
              Release Notes
            </a>
            <a
              href="#preview"
              className="hover:opacity-80 transition-opacity"
              style={{ color: 'var(--text-secondary)' }}
            >
              Interactive Preview
            </a>
          </div>
        </div>
        <div
          className="max-w-6xl mx-auto px-6 py-6 border-t flex flex-wrap items-center justify-between gap-4 text-xs"
          style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
        >
          <span>© 2026 {siteName}. GitHub-Native MDX Documentation CMS.</span>
          <span className="font-mono">v2.0.0 · Next.js + sidebar.json</span>
        </div>
      </footer>

      {/* Command-K Search Modal */}
      {cmdKOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Search documentation"
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-start justify-center pt-24 px-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setCmdKOpen(false);
          }}
        >
          <div
            className="w-full max-w-lg rounded-xl border shadow-2xl overflow-hidden"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <div
              className="px-4 py-3 border-b flex items-center gap-3"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <Search
                className="w-4 h-4 shrink-0"
                style={{ color: 'var(--text-secondary)' }}
                aria-hidden="true"
              />
              <input
                ref={searchInputRef}
                type="text"
                value={cmdKQuery}
                onChange={(e) => setCmdKQuery(e.target.value)}
                placeholder="Search documentation..."
                className="w-full bg-transparent border-0 p-0 text-sm focus:outline-none focus:ring-0"
                style={{ color: 'var(--text-primary)' }}
              />
              <button
                type="button"
                onClick={() => setCmdKOpen(false)}
                className="font-mono text-xs px-1.5 py-0.5 rounded border cursor-pointer"
                style={{
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-muted)',
                }}
              >
                ESC
              </button>
            </div>
            <div className="p-2 flex flex-col gap-1 text-sm max-h-80 overflow-y-auto">
              {filteredQuickActions.map((item) => (
                <a
                  key={item.label}
                  href={item.href}
                  onClick={() => setCmdKOpen(false)}
                  className="px-3 py-2 rounded-lg flex items-center justify-between hover:bg-orange-500/10 transition-colors"
                >
                  <span style={{ color: 'var(--text-primary)' }}>{item.label}</span>
                  <span
                    className="font-mono text-xs"
                    style={{ color: item.accent ? '#f38020' : 'var(--text-muted)' }}
                  >
                    {item.badge}
                  </span>
                </a>
              ))}

              {filteredDocs.length > 0 && (
                <>
                  <div
                    className="px-3 pt-2 pb-1 text-[11px] font-mono uppercase tracking-wider"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    Documents
                  </div>
                  {filteredDocs.map((doc) => (
                    <a
                      key={doc.slug}
                      href={`${links.docs}/${doc.slug}`}
                      onClick={() => setCmdKOpen(false)}
                      className="px-3 py-2 rounded-lg flex items-center justify-between gap-3 hover:bg-orange-500/10 transition-colors"
                    >
                      <span
                        className="truncate"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        {doc.title}
                      </span>
                      <span
                        className="font-mono text-xs shrink-0"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        {doc.folder}
                      </span>
                    </a>
                  ))}
                </>
              )}

              {cmdKQuery.trim() !== '' &&
                filteredQuickActions.length === 0 &&
                filteredDocs.length === 0 && (
                  <p
                    className="px-3 py-6 text-center text-xs"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    No matching documentation found.
                  </p>
                )}
            </div>
          </div>
        </div>
      )}

      {/* Toast Notification */}
      {toastMsg && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-6 right-6 z-50 px-4 py-2.5 rounded-lg border shadow-lg flex items-center gap-2 text-xs font-medium"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: '#f38020',
            color: 'var(--text-primary)',
          }}
        >
          <CheckCircle2
            className="w-4 h-4 shrink-0"
            style={{ color: '#10b981' }}
            aria-hidden="true"
          />
          <span>{toastMsg}</span>
        </div>
      )}
    </div>
  );
}
