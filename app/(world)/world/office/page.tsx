import Link from 'next/link';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { SESSION_COOKIE, authConfigFromEnv, verifySession } from '@/lib/world/auth';
import { FAILURE_COPY } from '@/lib/world/failures';
import { LANG_COOKIE, otherLang, parseLang, t } from '@/lib/world/i18n';
import { loadOfficeState } from '@/lib/world/office';
import { sharedRepository } from '@/lib/world/server';
import OfficeRoom from './OfficeRoom';
import './office.css';

/**
 * The floor.
 *
 * The first frame is drawn on the server from the database, so the room is
 * never empty while a client fetches. From there the client polls the same
 * state and reconciles: the room is a view of `world_tasks`, not an animation.
 */
export default async function OfficePage() {
  const jar = await cookies();
  const lang = parseLang(jar.get(LANG_COOKIE)?.value);
  const auth = authConfigFromEnv();
  const session = verifySession(jar.get(SESSION_COOKIE)?.value, { secret: auth.sessionSecret ?? '' });
  if (!session.valid) redirect('/world/login');

  const state = await loadOfficeState({ repository: () => sharedRepository() });

  return (
    <main className="world-shell world-office">
      <header className="world-bar">
        <span className="world-mark" aria-hidden="true">N</span>
        <span className="world-title">{t(lang, 'brand')}</span>
        <Link className="world-ghost world-nav" href="/world">{t(lang, 'console')}</Link>
        <span className="world-phase">{t(lang, 'officePhase')}</span>
        <form className="world-inline" action="/api/world/lang" method="post">
          <input type="hidden" name="to" value={otherLang(lang)} />
          <input type="hidden" name="next" value="/world/office" />
          <button className="world-ghost" type="submit">{t(lang, 'switchLanguage')}</button>
        </form>
        <form className="world-inline" action="/api/world/logout" method="post">
          <button className="world-ghost" type="submit">{t(lang, 'signOut')}</button>
        </form>
      </header>

      {state.status === 'ready' && state.view.employees.length > 0 ? (
        <OfficeRoom lang={lang} initial={state.view} />
      ) : null}

      {state.status === 'ready' && state.view.employees.length === 0 ? (
        <div className="world-console">
          <p className="world-panel world-empty">{t(lang, 'officeEmpty')}</p>
        </div>
      ) : null}

      {state.status === 'no_database' ? (
        <div className="world-console">
          <p className="world-panel world-empty">{t(lang, 'noDatabase')}</p>
        </div>
      ) : null}

      {state.status === 'failed' ? (
        <div className="world-console">
          <section className="world-panel world-wide" role="alert">
            <h2>{t(lang, FAILURE_COPY[state.failure.kind].title)}</h2>
            <p className="world-note">{t(lang, FAILURE_COPY[state.failure.kind].body)}</p>
            <dl className="world-facts">
              {state.failure.target ? (
                <div><dt>{t(lang, 'databaseTarget')}</dt><dd dir="ltr">{state.failure.target}</dd></div>
              ) : null}
              {state.failure.code ? (
                <div><dt>{t(lang, 'errorCode')}</dt><dd dir="ltr">{state.failure.code}</dd></div>
              ) : null}
            </dl>
            <p className="world-empty">{t(lang, 'failureLogHint')}</p>
          </section>
        </div>
      ) : null}
    </main>
  );
}
