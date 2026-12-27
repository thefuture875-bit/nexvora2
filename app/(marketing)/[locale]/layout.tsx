import type { Metadata, Viewport } from 'next';
import '../../globals.css';
import localFont from 'next/font/local';
import { siteUrl } from '@/lib/seo';
import { notFound } from 'next/navigation';
import { isLocale, locales } from '@/lib/content';
import Header from '@/components/Header';
import Footer from '@/components/Footer';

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
  metadataBase: new URL(siteUrl),
  title: { default: 'NEXVORA | Engineering, Software & AI Solutions', template: '%s | NEXVORA' },
};

export const viewport: Viewport = { themeColor: '#0B1F44' };

export function generateStaticParams() {
  return locales.map((locale) => ({ locale }));
}

export default async function LocaleLayout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const ld = { '@context': 'https://schema.org', '@type': 'Organization', name: 'NEXVORA', slogan: 'Design. Develop. Innovate.', url: siteUrl };
  return (
    <html lang={locale} dir={locale === 'ar' ? 'rtl' : 'ltr'} className={`${display.variable} ${body.variable} ${arabic.variable}`}>
      <body>
        <div className={`site-shell ${locale === 'ar' ? 'rtl' : 'ltr'}`}>
          <a className="skip-link" href="#content">{locale === 'ar' ? 'تخطَّ إلى المحتوى' : 'Skip to content'}</a>
          <Header locale={locale} />
          <div id="content" tabIndex={-1}>{children}</div>
          <Footer locale={locale} />
        </div>
        {process.env.NEXT_PUBLIC_SITE_URL && (
          <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, '\\u003c') }} />
        )}
      </body>
    </html>
  );
}
