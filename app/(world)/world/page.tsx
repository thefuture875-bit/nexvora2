import Link from 'next/link';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { SESSION_COOKIE, authConfigFromEnv, verifySession } from '@/lib/world/auth';
import { loadConsoleState } from '@/lib/world/console';
import { FAILURE_COPY } from '@/lib/world/failures';
import { LANG_COOKIE, formatNumber, formatUsd, otherLang, parseLang, statusLabel, t, type WorldKey } from '@/lib/world/i18n';
import { firstParam, isUuid } from '@/lib/world/ids';
import { sharedRepository } from '@/lib/world/server';

const ERRORS: Record<string, WorldKey> = {
  invalid: 'invalidInput',
  nodb: 'noDatabase',
  noemployee: 'noEmployee',
  db: 'dbWriteFailed',
  notfound: 'taskNotFound',
  notretryable: 'notRetryable',
  recovered: 'recoveredTasks',
};

export default async function WorldPage({ searchParams }: { searchParams: Promise<{ task?: string | string[]; e?: string }> }) {
  const params = await searchParams;
  const rawTask = firstParam(params.task);
  const taskId = isUuid(rawTask) ? rawTask : null;
  const invalidTask = Boolean(rawTask) && !taskId;
  const jar = await cookies();
  const lang = parseLang(jar.get(LANG_COOKIE)?.value);
  const auth = authConfigFromEnv();
  const session = verifySession(jar.get(SESSION_COOKIE)?.value, { secret: auth.sessionSecret ?? '' });
  if (!session.valid) redirect('/world/login');

  // A database that cannot be read is a state this page draws, not an exception it throws.
  const state = await loadConsoleState({ taskId, lang, repository: () => sharedRepository() });
  const view = state.status === 'ready' ? state.view : null;
  const message = params.e ? ERRORS[params.e] : undefined;
  const employeeName = new Map((view?.employees ?? []).map((employee) => [employee.id, employee.name]));

  return (
    <main className="world-shell">
      <header className="world-bar">
        <span className="world-mark" aria-hidden="true">N</span>
        <span className="world-title">{t(lang, 'brand')}</span>
        <Link className="world-ghost world-nav" href="/world/office">{t(lang, 'office')}</Link>
        <span className="world-phase">{t(lang, 'phase')}</span>
        <form className="world-inline" action="/api/world/lang" method="post">
          <input type="hidden" name="to" value={otherLang(lang)} />
          <input type="hidden" name="next" value="/world" />
          <button className="world-ghost" type="submit">{t(lang, 'switchLanguage')}</button>
        </form>
        <form className="world-inline" action="/api/world/logout" method="post">
          <button className="world-ghost" type="submit">{t(lang, 'signOut')}</button>
        </form>
      </header>

      <div className="world-console">
        <section className="world-intro">
          <h1>{t(lang, 'consoleTitle')}</h1>
          <p className="world-note">{t(lang, 'consoleLede')}</p>
        </section>

          {message ? <p className="world-alert" role="alert">{t(lang, message)}</p> : null}
          {invalidTask ? <p className="world-alert" role="alert">{t(lang, 'invalidTaskId')}</p> : null}

        {state.status === 'no_database' ? (
          <p className="world-panel world-empty">{t(lang, 'noDatabase')}</p>
        ) : null}

        {state.status === 'failed' ? (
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
        ) : null}

        {view ? (
          <div className="world-grid">
            <section className="world-panel">
              <h2>{t(lang, 'newTask')}</h2>
              <form className="world-form" action="/api/world/tasks" method="post">
                <label className="world-field">
                  <span>{t(lang, 'titleLabel')}</span>
                  <input type="text" name="title" maxLength={120} required placeholder={t(lang, 'titleHint')} />
                </label>
                <label className="world-field">
                  <span>{t(lang, 'briefLabel')}</span>
                  <textarea name="brief" rows={6} maxLength={4000} required placeholder={t(lang, 'briefHint')} />
                </label>
                <button className="world-button" type="submit">{t(lang, 'runTask')}</button>
              </form>
            </section>

            <section className="world-panel">
              <h2>{t(lang, 'recentTasks')}</h2>
              {view.tasks.length === 0 ? (
                <p className="world-empty">{t(lang, 'emptyTasks')}</p>
              ) : (
                <ul className="world-list">
                  {view.tasks.map((task) => (
                    <li key={task.id} className={view.selected?.id === task.id ? 'is-selected' : undefined}>
                      <a href={`/world?task=${encodeURIComponent(task.id)}`}>
                        <span className="world-task-title">{task.title}</span>
                        <span className={`world-badge world-badge-${task.status}`}>{statusLabel(lang, task.status)}</span>
                        <span className="world-task-meta">
                          {employeeName.get(task.employeeId) ?? task.employeeId.slice(0, 8)} · {formatUsd(lang, task.costUsd)}
                        </span>
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {view.selected ? (
              <section className="world-panel world-wide">
                <h2>{view.selected.title}</h2>
                {view.selected.status === 'queued' || view.selected.status === 'running' ? (
                  <form className="world-actions" action={`/api/world/tasks/${encodeURIComponent(view.selected.id)}`} method="post">
                    <input type="hidden" name="action" value="cancel" />
                    <button className="world-ghost" type="submit">{t(lang, 'cancelTask')}</button>
                    <p className="world-empty">{t(lang, 'cancelNote')}</p>
                  </form>
                ) : null}
                {view.selected.status === 'failed' || view.selected.status === 'cancelled' ? (
                  <form className="world-actions" action={`/api/world/tasks/${encodeURIComponent(view.selected.id)}`} method="post">
                    <input type="hidden" name="action" value="retry" />
                    <button className="world-button" type="submit">{t(lang, 'retryTask')}</button>
                    <p className="world-empty">{t(lang, 'retryNote')}</p>
                  </form>
                ) : null}
                <dl className="world-facts">
                  <div><dt>{t(lang, 'status')}</dt><dd>{statusLabel(lang, view.selected.status)}</dd></div>
                  <div><dt>{t(lang, 'tokensIn')}</dt><dd>{formatNumber(lang, view.selected.tokensIn)}</dd></div>
                  <div><dt>{t(lang, 'tokensOut')}</dt><dd>{formatNumber(lang, view.selected.tokensOut)}</dd></div>
                  <div><dt>{t(lang, 'cost')}</dt><dd>{formatUsd(lang, view.selected.costUsd)}</dd></div>
                  <div><dt>{t(lang, 'attempts')}</dt><dd>{formatNumber(lang, view.calls.length)}</dd></div>
                  {view.selected.retryOf ? (
                    <div>
                      <dt>{t(lang, 'retryOf')}</dt>
                      <dd><a href={`/world?task=${encodeURIComponent(view.selected.retryOf)}`}>{view.selected.retryOf.slice(0, 8)}</a></dd>
                    </div>
                  ) : null}
                </dl>
                {view.calls.length > 0 ? (
                  <table className="world-table">
                    <thead>
                      <tr>
                        <th>#</th>
                        <th>{t(lang, 'attempts')}</th>
                        <th>{t(lang, 'cost')}</th>
                        <th>{t(lang, 'errorLabel')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {view.calls.map((call) => (
                        <tr key={call.id}>
                          <td>{formatNumber(lang, call.attempt)}</td>
                          <td>{call.provider}/{call.model} · {formatNumber(lang, call.latencyMs)}ms</td>
                          <td>{formatUsd(lang, call.costUsd)}</td>
                          <td className="world-error-cell">{call.error ?? ''}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : null}
                {view.selected.status === 'succeeded' && view.selected.output ? (
                  <>
                    <h3>{t(lang, 'output')}</h3>
                    <pre className="world-output">{view.selected.output}</pre>
                  </>
                ) : null}
                {view.selected.error ? (
                  <>
                    <h3>{t(lang, 'errorLabel')}</h3>
                    <p className="world-alert">{view.selected.error}</p>
                  </>
                ) : null}
              </section>
            ) : null}
          </div>
        ) : null}
      </div>
    </main>
  );
}
