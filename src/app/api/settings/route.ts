import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getSiteSettings, saveSiteSettingsWithMeta } from '@/lib/docs-store';
import type { SiteSettings } from '@/types/docs';
import { isSafeHref } from '@/lib/core/header-nav';
import { requireSameOriginForCookieMutation } from '@/lib/oauth';

export const dynamic = 'force-dynamic';

const SAFE_LOGO_DATA_URL_RE =
  /^data:image\/(png|jpeg|jpg|webp|gif|svg\+xml);base64,[A-Za-z0-9+/=]+$/;

const settingsSchema = z.object({
  siteName: z.string().trim().min(1).max(80),
  domain: z.string().trim().min(1).max(120),
  tagline: z.string().max(240),
  repository: z.string().trim().min(1).max(160),
  branch: z.string().trim().min(1).max(60),
  defaultTheme: z.enum(['light', 'dark']),
  themeModePreference: z.enum(['light', 'dark', 'system']).optional(),
  logoPreset: z.enum(['orange-book', 'emerald-code', 'amber-spark', 'slate-minimal']),
  customLogoDataUrl: z
    .string()
    .max(260000)
    .refine(
      (val) => val === '' || SAFE_LOGO_DATA_URL_RE.test(val),
      'Logo must be a valid PNG, JPG, WebP, GIF, or SVG image data URL.'
    )
    .optional(),
  accentColor: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  accentPreset: z.enum(['orange', 'amber', 'emerald', 'ocean']).optional(),
  fontPairing: z.enum(['redhat-instrument', 'inter-geist', 'plusjakarta-ibm']).optional(),
  codeTheme: z.enum(['github-dark', 'vitesse', 'one-dark-pro']).optional(),
  cornerRadius: z.enum(['8px', '14px', '18px', '24px']).optional(),
  buttonStyle: z.enum(['solid', 'soft', 'pill']).optional(),
  enableSearch: z.boolean(),
  enableCopyMarkdown: z.boolean().optional(),
  enableToc: z.boolean(),
  enableFeedback: z.boolean().optional(),
  cursorEffect: z.enum(['none', 'ring', 'dot-trail', 'spotlight', 'crosshair']).optional(),
  buttonZoomEffect: z.enum(['none', 'dock-subtle', 'dock-macos', 'magnetic-pop']).optional(),
  buttonHoverEffect: z
    .enum(['none', 'fill-sweep', 'fill-rising', 'fill-radial', 'fill-shine'])
    .optional(),
  headerNav: z
    .array(
      z.object({
        id: z.string().trim().min(1).max(64),
        label: z.string().trim().min(1).max(40),
        href: z
          .string()
          .trim()
          .min(1)
          .max(240)
          .refine(isSafeHref, 'Menu link must start with /, #, http://, or https://'),
        openInNewTab: z.boolean().optional(),
        children: z
          .array(
            z.object({
              id: z.string().trim().min(1).max(64),
              label: z.string().trim().min(1).max(48),
              href: z
                .string()
                .trim()
                .min(1)
                .max(240)
                .refine(isSafeHref, 'Sub-menu link must start with /, #, http://, or https://'),
              description: z.string().max(80).optional(),
              openInNewTab: z.boolean().optional(),
            })
          )
          .max(12)
          .optional(),
      })
    )
    .max(10)
    .optional(),
});

export async function GET() {
  const settings = await getSiteSettings();
  return NextResponse.json({ settings });
}

export async function PUT(request: NextRequest) {
  const csrfError = requireSameOriginForCookieMutation(request);
  if (csrfError) return csrfError;

  try {
    const body = await request.json();
    const parsed = settingsSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid settings payload.' },
        { status: 400 }
      );
    }
    const result = await saveSiteSettingsWithMeta(parsed.data as SiteSettings);
    return NextResponse.json(result);
  } catch (error) {
    return NextResponse.json(
      { error: (error as Error).message || 'Failed to save settings.' },
      { status: 500 }
    );
  }
}
