'use client';

import type { ComponentType } from 'react';
import {
  Activity,
  BadgeCheck,
  Bell,
  Blocks,
  BookOpen,
  Bookmark,
  Box,
  Calendar,
  CheckCircle2,
  Cloud,
  Code2,
  Compass,
  Cpu,
  Database,
  FileCode,
  FileDiff,
  FileText,
  Folder,
  FolderKanban,
  FolderOpen,
  Gauge,
  GitBranch,
  GitCommitHorizontal,
  GitFork,
  GitMerge,
  Globe,
  History,
  Image,
  Info,
  Key,
  Layers,
  LayoutDashboard,
  LayoutGrid,
  Link2,
  ListTree,
  Lock,
  Package,
  Palette,
  Rocket,
  Search,
  Server,
  Settings,
  Shield,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  SquarePen,
  Star,
  Tag,
  Terminal,
  Webhook,
  Zap,
} from 'lucide-react';

interface IconProps {
  className?: string;
  strokeWidth?: number;
  'aria-hidden'?: boolean;
}

const ICON_MAP: Record<string, ComponentType<IconProps>> = {
  rocket: Rocket,
  'shield-check': ShieldCheck,
  shield: Shield,
  'code-2': Code2,
  'book-open': BookOpen,
  terminal: Terminal,
  webhook: Webhook,
  layers: Layers,
  history: History,
  'file-text': FileText,
  lock: Lock,
  key: Key,
  folder: Folder,
  sparkles: Sparkles,
  zap: Zap,
  database: Database,
  globe: Globe,
  cpu: Cpu,
  'git-branch': GitBranch,
  compass: Compass,
  package: Package,
  server: Server,
  cloud: Cloud,
  settings: Settings,
  bookmark: Bookmark,
  tag: Tag,
  bell: Bell,
  star: Star,
  box: Box,
  'layout-grid': LayoutGrid,
  'layout-dashboard': LayoutDashboard,
  'square-pen': SquarePen,
  'git-fork': GitFork,
  'git-commit-horizontal': GitCommitHorizontal,
  'git-merge': GitMerge,
  image: Image,
  activity: Activity,
  'sliders-horizontal': SlidersHorizontal,
  'check-circle-2': CheckCircle2,
  'folder-open': FolderOpen,
  'folder-kanban': FolderKanban,
  'file-code': FileCode,
  'file-diff': FileDiff,
  palette: Palette,
  calendar: Calendar,
  info: Info,
  gauge: Gauge,
  'badge-check': BadgeCheck,
  blocks: Blocks,
  'link-2': Link2,
  'list-tree': ListTree,
  search: Search,
};

interface SidebarLucideIconProps {
  name?: string;
  fallback?: string;
  className?: string;
}

export function SidebarLucideIcon({
  name,
  fallback = 'file-text',
  className = 'h-4 w-4 shrink-0',
}: SidebarLucideIconProps) {
  const Icon =
    (name && ICON_MAP[name]) ||
    ICON_MAP[fallback] ||
    FileText;
  return <Icon className={className} aria-hidden />;
}
