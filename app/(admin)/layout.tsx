import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import { cookies } from 'next/headers';
import { ADMIN_LANG_COOKIE, adminDir, parseAdminLang } from '@/lib/cms/admin-copy';
import './admin.css';

const display = localFont({ src: [{ path: '../fonts/SpaceGrotesk-latin.woff2', weight: '500 700', style: 'normal' }], variable: '--font-display', display: 'swap' });
const body = localFont({ src: [{ path: '../fonts/Inter-latin.woff2', weight: '400 700', style: 'normal' }], variable: '--font-body', display: 'swap' });
const arabic = localFont({
  src: [
    { path: '../fonts/IBMPlexSansArabic-400.woff2', weight: '400', style: 'normal' },
    { path: '../fonts/IBMPlexSansArabic-500.woff2', weight: '500', style: 'normal' },
    { path: '../fonts/IBMPlexSansArabic-600.woff2', weight: '600', style: 'normal' },
    { path: '../fonts/IBMPlexSansArabic-700.woff2', weight: '700', style: 'normal' },
  ],
  variable: '--font-arabic',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'NEXVORA — إدارة المحتوى',
  description: 'لوحة محتوى الموقع.',
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { themeColor: '#0B1F44' };

/** Arabic first: the direction follows the language cookie, and Arabic is the default. */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const lang = parseAdminLang((await cookies()).get(ADMIN_LANG_COOKIE)?.value);
  return (
    <html lang={lang} dir={adminDir(lang)} className={`${display.variable} ${body.variable} ${arabic.variable}`}>
      <body className={`admin-body admin-${lang}`}>{children}</body>
    </html>
  );
}
