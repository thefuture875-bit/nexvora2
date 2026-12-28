import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { loginAction } from '@/lib/salon/actions';
import { currentUser } from '@/lib/salon/auth';
import { LANG_COOKIE, parseLang, t } from '@/lib/salon/i18n';

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ e?: string }> }) {
  const params = await searchParams;
  const user = await currentUser();
  if (user) redirect(user.role === 'platform' ? '/salon/salons' : '/salon');
  const jar = await cookies();
  const lang = parseLang(jar.get(LANG_COOKIE)?.value);
  const error = params.e ? t(lang, params.e) : '';

  return (
    <div className="login-wrap" dir={lang === 'ar' ? 'rtl' : 'ltr'}>
      <div className="login-card">
        <div className="brand" style={{ padding: 0, marginBottom: 18 }}>
          <span className="brand-mark">✂</span>
          <div>
            <div className="brand-name" style={{ color: '#12211d' }}>{t(lang, 'product')}</div>
            <div className="brand-sub" style={{ color: '#6b7a76' }}>NEXVORA</div>
          </div>
        </div>
        <h1>{t(lang, 'loginTitle')}</h1>
        <p className="lede">{t(lang, 'loginLede')}</p>
        {error ? <div className="alert err" role="alert">{error}</div> : null}
        <form action={loginAction}>
          <div className="field">
            <label htmlFor="username">{t(lang, 'username')}</label>
            <input id="username" name="username" autoComplete="username" required dir="ltr" />
          </div>
          <div className="field">
            <label htmlFor="password">{t(lang, 'password')}</label>
            <input id="password" name="password" type="password" autoComplete="current-password" required dir="ltr" />
          </div>
          <button className="btn primary" type="submit" style={{ marginTop: 6 }}>{t(lang, 'signIn')}</button>
        </form>
      </div>
    </div>
  );
}
