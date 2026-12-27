import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import { cookies } from 'next/headers';
import { LANG_COOKIE, dirFor, parseLang } from '@/lib/world/i18n';
import './world.css';

const display = localFont({ src: [{ path: '../../fonts/SpaceGrotesk-latin.woff2', weight: '500 700', style: 'normal' }], variable: '--font-display', display: 'swap' });
const body = localFont({ src: [{ path: '../../fonts/Inter-latin.woff2', weight: '400 700', style: 'normal' }], variable: '--font-body', display: 'swap' });
const arabic = localFont({
  src: [
    { path: '../../fonts/IBMPlexSansArabic-400.woff2', weight: '400', style: 'normal' },
    { path: '../../fonts/IBMPlexSansArabic-500.woff2', weight: '500', style: 'normal' },
    { path: '../../fonts/IBMPlexSansArabic-600.woff2', weight: '600', style: 'normal' },
    { path: '../../fonts/IBMPlexSansArabic-700.woff2', weight: '700', style: 'normal' },
  ],
  variable: '--font-arabic',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'NEXVORA AI WORLD',
  description: 'The NEXVORA virtual company.',
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { themeColor: '#050C18' };

/** The language is a cookie, so every world page renders in the owner's language with the right direction. */
export default async function WorldLayout({ children }: { children: React.ReactNode }) {
  const lang = parseLang((await cookies()).get(LANG_COOKIE)?.value);
  return (
    <html lang={lang} dir={dirFor(lang)} className={`${display.variable} ${body.variable} ${arabic.variable}`}>
      <body className={lang === 'ar' ? 'world-ar' : 'world-en'}>{children}</body>
    </html>
  );
}
