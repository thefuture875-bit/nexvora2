import Link from 'next/link';
import Logo from './Logo';
import type { Locale } from '@/lib/content';

export default function Footer({ locale }: { locale: Locale }) {
  const ar = locale === 'ar';
  return (
    <footer className="site-footer">
      <div className="container footer-inner">
        <div>
          <Logo locale={locale} />
          <p className="tagline" lang="en" dir="ltr">Design. Develop. Innovate.</p>
        </div>
        <div className="footer-links">
          <Link href={`/${locale}/about`}>{ar ? 'من نحن' : 'About'}</Link>
          <Link href={`/${locale}/services`}>{ar ? 'الخدمات' : 'Services'}</Link>
          <Link href={`/${locale}/portfolio`}>{ar ? 'الأعمال' : 'Portfolio'}</Link>
          <Link href={`/${locale}/contact`}>{ar ? 'تواصل معنا' : 'Contact'}</Link>
        </div>
        <small>© {new Date().getFullYear()} NEXVORA. {ar ? 'جميع الحقوق محفوظة.' : 'All rights reserved.'}</small>
      </div>
    </footer>
  );
}
