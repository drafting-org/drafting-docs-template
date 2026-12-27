# Drafting Docs

A real **Next.js App Router** documentation CMS and developer portal built with pure TypeScript components, Tailwind CSS v4, and Recharts. All dashboard metrics, charts, status breakdowns, author statistics, and content quality checks are computed live from real MDX files stored in `content/docs/`.

## Structure

- `content/docs/` — 16 real `.mdx` documentation pages across 5 folders (`getting-started`, `guides`, `api-reference`, `sdk-cli`, `changelog`)
- `content/sidebar.json` — Editable navigation tree for the public docs reader
- `content/site-settings.json` — Workspace identity, repository metadata, and reader preferences
- `public/media/` — Documentation images and diagrams served directly by Next.js
- `src/types/docs.ts` — Shared strict TypeScript interfaces
- `src/lib/` — Server-side MDX repository loader, live analytics aggregator, Markdown block parser, and formatting helpers
- `src/components/` — Pure TypeScript reusable UI, layout, Recharts chart, safe MDX renderer, and feature client components
- `src/app/` — Next.js App Router pages and REST API Route Handlers

## Routes

- `/` — Landing page with live repository metrics
- `/dashboard` — Real overview dashboard with timeframe filters, Recharts graphs, status donut, health checks, and Git history
- `/documents` — Searchable, filterable, sortable MDX documents manager
- `/folders` — Folder inventory and directory creation
- `/editor` & `/editor/[folder]/[slug]` — Split-pane MDX editor with live safe preview
- `/sidebar` — Interactive `sidebar.json` builder with broken-link detection
- `/analytics` — Deep analytics, content composition, contributor table, and quality audit
- `/commits` — Real Git commit log and recent MDX updates
- `/media` — Image asset manager for `public/media/`
- `/settings` — Persistent site and theme settings
- `/docs` & `/docs/[folder]/[slug]` — Public 3-pane MDX documentation reader

## Development
[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fdrafting-org%2Fdrafting-docs-template&env=ADMIN_PASSWORD&envDescription=Set%20a%20password%20to%20protect%20your%20Admin%20panel)

```bash
npm install
npm run dev
```

Verify types and build for production:

```bash
npm run lint
npm run build
```
