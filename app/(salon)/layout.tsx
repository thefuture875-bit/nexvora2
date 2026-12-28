import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import '../globals.css';
import './salon.css';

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
  title: 'نظام إدارة الصالون',
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { themeColor: '#0b3b34' };

export default function SalonRootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl" className={arabic.variable}>
      <body className="salon-body">{children}</body>
    </html>
  );
}
