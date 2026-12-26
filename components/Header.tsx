'use client';
import { usePathname } from 'next/navigation';
import Link from 'next/link';
import Logo from './Logo';
import { getContent, type Locale, type PageKey } from '@/lib/content';

export default function Header({ locale }: { locale: Locale }) {
  const c = getContent(locale);
  const other = locale === 'en' ? 'ar' : 'en';
  const path = usePathname();
  const active = path.split('/')[2];
  const links: { key: PageKey; href: string }[] = [
    { key: 'about', href: `/${locale}/about` },
    { key: 'services', href: `/${locale}/services` },
    { key: 'portfolio', href: `/${locale}/portfolio` },
    { key: 'contact', href: `/${locale}/contact` },
  ];
  return (
    <header className="site-header">
      <div className="header-inner">
        <Logo locale={locale} />
        <details key={path} className="mobile-nav">
          <summary aria-label={locale === 'ar' ? 'فتح القائمة' : 'Open menu'}>
            <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true" focusable="false">
              <path d="M4 7h16M4 12h16M4 17h16" />
            </svg>
          </summary>
          <nav aria-label={locale === 'ar' ? 'التنقل الرئيسي' : 'Main navigation'}>
            {links.map((x) => (
              <Link key={x.key} href={x.href} aria-current={active === x.key ? 'page' : undefined}>
                {c.nav[x.key]}
              </Link>
            ))}
          </nav>
        </details>
        <nav className="desktop-nav" aria-label={locale === 'ar' ? 'التنقل الرئيسي' : 'Main navigation'}>
          {links.map((x) => (
            <Link key={x.key} href={x.href} aria-current={active === x.key ? 'page' : undefined}>
              {c.nav[x.key]}
            </Link>
          ))}
        </nav>
        <div className="header-actions">
          <Link
            className="language"
            href={path.replace(/^\/(en|ar)/, `/${other}`)}
            hrefLang={other}
            lang={other}
            aria-label={locale === 'en' ? 'Switch to Arabic' : 'Switch to English'}
          >
            {locale === 'en' ? 'العربية' : 'English'}
          </Link>
          <Link className="button button-small" href={`/${locale}/contact`}>{c.nav.contactCta}</Link>
        </div>
      </div>
    </header>
  );
}
