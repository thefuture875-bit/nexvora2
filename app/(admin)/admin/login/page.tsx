import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { loginAction } from '@/lib/cms/actions';
import { adminT, parseAdminLang, ADMIN_LANG_COOKIE, type AdminKey } from '@/lib/cms/admin-copy';
import { CONTENT_COOKIE, contentAuthFromEnv, sessionIsValid } from '@/lib/cms/auth';

const ERRORS: Record<string, AdminKey> = { bad: 'loginBad', throttled: 'loginThrottled', unconfigured: 'loginUnconfigured', session: 'loginExpired' };

export const dynamic = 'force-dynamic';

export default async function ContentLoginPage({ searchParams }: { searchParams: Promise<{ e?: string }> }) {
  const params = await searchParams;
  const jar = await cookies();
  const lang = parseAdminLang(jar.get(ADMIN_LANG_COOKIE)?.value);
  const auth = contentAuthFromEnv();
  if (sessionIsValid(jar.get(CONTENT_COOKIE)?.value, auth)) redirect('/admin');
  const message = params.e ? ERRORS[params.e] : undefined;
  const t = (key: AdminKey) => adminT(lang, key);

  return (
    <div className="admin-login">
      <div className="admin-login-card">
        <span className="admin-mark" aria-hidden="true">N</span>
        <h1>{t('loginTitle')}</h1>
        <p className="admin-lede">{t('loginLede')}</p>
        {message ? <p className="admin-alert" role="alert">{t(message)}</p> : null}
        <form className="admin-form" action={loginAction}>
          <label className="admin-field">
            <span>{t('passwordLabel')}</span>
            <input type="password" name="password" autoComplete="current-password" required autoFocus />
          </label>
          <button className="admin-button" type="submit">{t('signIn')}</button>
        </form>
      </div>
    </div>
  );
}
