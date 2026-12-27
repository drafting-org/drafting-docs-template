import { BookOpen, Code2, Sparkles, BookMarked } from 'lucide-react';
import type { LogoPresetId } from '@/types/docs';

interface BrandMarkProps {
  preset?: LogoPresetId;
  customLogoUrl?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  alt?: string;
}

const PRESET_STYLES: Record<LogoPresetId, { bg: string; fg: string }> = {
  'orange-book': { bg: '#F38020', fg: '#1D1F20' },
  'emerald-code': { bg: '#10B981', fg: '#09090B' },
  'amber-spark': { bg: '#FAAE40', fg: '#1D1F20' },
  'slate-minimal': { bg: '#1D1F20', fg: '#FFFFFF' },
};

const SIZE_CLASSES: Record<'xs' | 'sm' | 'md' | 'lg', { box: string; icon: string; radius: string }> = {
  xs: { box: 'h-3.5 w-3.5', icon: 'h-2.5 w-2.5', radius: 'rounded-[3px]' },
  sm: { box: 'h-7 w-7', icon: 'h-4 w-4', radius: 'rounded-lg' },
  md: { box: 'h-8 w-8', icon: 'h-4 w-4', radius: 'rounded-lg' },
  lg: { box: 'h-12 w-12', icon: 'h-6 w-6', radius: 'rounded-[12px]' },
};

export function BrandMark({
  preset = 'orange-book',
  customLogoUrl,
  size = 'sm',
  alt = 'Brand logo',
}: BrandMarkProps) {
  const style = PRESET_STYLES[preset] ?? PRESET_STYLES['orange-book'];
  const sizing = SIZE_CLASSES[size];

  if (customLogoUrl && customLogoUrl.startsWith('data:image/')) {
    return (
      <span
        className={`inline-flex ${sizing.box} shrink-0 items-center justify-center overflow-hidden ${sizing.radius}`}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={customLogoUrl} alt={alt} className="h-full w-full object-cover" />
      </span>
    );
  }

  return (
    <span
      className={`inline-flex ${sizing.box} shrink-0 items-center justify-center ${sizing.radius}`}
      style={{ backgroundColor: style.bg, color: style.fg }}
      aria-hidden="true"
    >
      {preset === 'emerald-code' && <Code2 className={sizing.icon} />}
      {preset === 'amber-spark' && <Sparkles className={sizing.icon} />}
      {preset === 'slate-minimal' && <BookMarked className={sizing.icon} />}
      {preset === 'orange-book' && <BookOpen className={sizing.icon} />}
    </span>
  );
}
