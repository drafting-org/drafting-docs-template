import type { Metadata } from 'next';
import { Red_Hat_Text, Instrument_Sans, Spline_Sans_Mono } from 'next/font/google';
import { ThemeProvider } from '@/components/theme/ThemeProvider';
import { MotionEnhancer } from '@/components/ui/MotionEnhancer';
import { getSiteSettings } from '@/lib/docs-store';
import './globals.css';

const redHatText = Red_Hat_Text({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-red-hat-text',
});

const instrumentSans = Instrument_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-instrument-sans',
});

const splineSansMono = Spline_Sans_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-spline-sans-mono',
});

export const metadata: Metadata = {
  title: 'Drafting Docs — Git-Backed MDX Documentation Studio',
  description:
    'Next.js MDX documentation CMS with live repository analytics, interactive charts, split-pane editor, and sidebar builder.',
  openGraph: {
    title: 'Drafting Docs — Git-Backed MDX Documentation Studio',
    description:
      'Next.js MDX documentation CMS with live repository analytics, interactive charts, split-pane editor, and sidebar builder.',
  },
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const settings = await getSiteSettings();
  const initialTheme = settings.defaultTheme === 'dark' ? 'dark' : 'light';
  const cursorEffect = settings.cursorEffect ?? 'none';
  const buttonZoomEffect = settings.buttonZoomEffect ?? 'none';
  const buttonHoverEffect = settings.buttonHoverEffect ?? 'none';
  const themeInitScript = `(function(){try{var k='drafting_theme_mode';var s=window.localStorage.getItem(k);var m=(s==='dark'||s==='light')?s:'${initialTheme}';var r=document.documentElement;r.classList.toggle('dark',m==='dark');r.classList.toggle('light',m==='light');r.dataset.theme=m;r.style.colorScheme=m;}catch(e){}})();`;

  return (
    <html
      lang="en"
      data-theme={initialTheme}
      data-cursor-effect={cursorEffect}
      data-button-zoom={buttonZoomEffect}
      data-button-hover={buttonHoverEffect}
      suppressHydrationWarning
      className={`${initialTheme} ${redHatText.variable} ${instrumentSans.variable} ${splineSansMono.variable}`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="min-h-screen bg-[#F9FAFB] text-[#1D1F20] transition-colors duration-200 dark:bg-[#09090B] dark:text-[#F4F4F5] antialiased">
        <ThemeProvider defaultTheme={initialTheme}>
          <MotionEnhancer
            initialCursorEffect={cursorEffect}
            initialButtonZoom={buttonZoomEffect}
            initialButtonHover={buttonHoverEffect}
          />
          {children}
        </ThemeProvider>
      </body>
    </html>
  );
}
