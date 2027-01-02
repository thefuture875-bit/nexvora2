import Link from 'next/link';
import { logoutAction, setAdminLangAction } from '@/lib/cms/actions';
import { adminT, type AdminLang } from '@/lib/cms/admin-copy';

/** The bar every signed-in admin page carries. No client JavaScript: plain forms. */
export default function AdminShell({ lang, current, children }: { lang: AdminLang; current: 'work' | 'team' | 'login'; children: React.ReactNode }) {
  const t = (key: Parameters<typeof adminT>[1]) => adminT(lang, key);
  return (
    <>
      <header className="admin-bar">
        <div className="admin-bar-inner">
          <Link className="admin-brand" href="/admin">
            <span className="admin-mark" aria-hidden="true">N</span>
            <span>{t('brand')}</span>
          </Link>
          <nav className="admin-nav" aria-label={t('brand')}>
            <Link href="/admin" aria-current={current === 'work' ? 'page' : undefined}>{t('worksTitle')}</Link>
            <Link href="/admin#team" aria-current={current === 'team' ? 'page' : undefined}>{t('peopleTitle')}</Link>
          </nav>
          <span className="admin-spacer" />
          <Link className="admin-ghost" href={`/${lang === 'ar' ? 'ar' : 'en'}`}>{t('siteLink')}</Link>
          <form action={setAdminLangAction}>
            <input type="hidden" name="lang" value={lang === 'ar' ? 'en' : 'ar'} />
            <input type="hidden" name="next" value="/admin" />
            <button className="admin-ghost" type="submit">{t('switchLanguage')}</button>
          </form>
          <form action={logoutAction}>
            <button className="admin-ghost" type="submit">{t('signOut')}</button>
          </form>
        </div>
      </header>
      <main className="admin-wrap">{children}</main>
    </>
  );
}
