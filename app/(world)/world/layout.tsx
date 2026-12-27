import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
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

export default function WorldLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" dir="ltr" className={`${display.variable} ${body.variable} ${arabic.variable}`}>
      <body>{children}</body>
    </html>
  );
}
