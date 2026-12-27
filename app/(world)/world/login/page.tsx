import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { SESSION_COOKIE, authConfigFromEnv, verifySession } from '@/lib/world/auth';
import { LANG_COOKIE, otherLang, parseLang, t, type WorldKey } from '@/lib/world/i18n';

const MESSAGES: Record<string, WorldKey> = {
  bad: 'loginBad',
  throttled: 'loginThrottled',
  unconfigured: 'loginUnconfigured',
  session: 'loginExpired',
};

export default async function WorldLoginPage({ searchParams }: { searchParams: Promise<{ e?: string }> }) {
  const params = await searchParams;
  const jar = await cookies();
  const lang = parseLang(jar.get(LANG_COOKIE)?.value);
  const auth = authConfigFromEnv();
  if (verifySession(jar.get(SESSION_COOKIE)?.value, { secret: auth.sessionSecret ?? '' }).valid) redirect('/world');

  const message = params.e ? MESSAGES[params.e] : undefined;
  return (
    <main className="world-shell">
      <header className="world-bar">
        <span className="world-mark" aria-hidden="true">N</span>
        <span className="world-title">{t(lang, 'brand')}</span>
        <span className="world-spacer" />
        <form className="world-inline" action="/api/world/lang" method="post">
          <input type="hidden" name="to" value={otherLang(lang)} />
          <input type="hidden" name="next" value="/world/login" />
          <button className="world-ghost" type="submit">{t(lang, 'switchLanguage')}</button>
        </form>
      </header>
      <section className="world-stage">
        <p className="world-eyebrow">{t(lang, 'phase')}</p>
        <h1>{t(lang, 'loginTitle')}</h1>
        <p className="world-note">{t(lang, 'loginLede')}</p>
        {message ? <p className="world-alert" role="alert">{t(lang, message)}</p> : null}
        <form className="world-form" action="/api/world/login" method="post">
          <label className="world-field">
            <span>{t(lang, 'passwordLabel')}</span>
            <input type="password" name="password" autoComplete="current-password" required autoFocus />
          </label>
          <button className="world-button" type="submit">{t(lang, 'signIn')}</button>
        </form>
      </section>
    </main>
  );
}
