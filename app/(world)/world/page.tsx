import Link from 'next/link';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { SESSION_COOKIE, authConfigFromEnv, verifySession } from '@/lib/world/auth';
import { loadConsoleState } from '@/lib/world/console';
import { FAILURE_COPY } from '@/lib/world/failures';
import { DEFAULT_MAX_STEPS, runEstimate } from '@/lib/world/run-brief';
import { LANG_COOKIE, formatNumber, formatUsd, kindLabel, otherLang, parseLang, statusLabel, t, verdictLabel, type WorldKey } from '@/lib/world/i18n';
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

export default async function WorldPage({
  searchParams,
}: {
  searchParams: Promise<{ task?: string | string[]; run?: string | string[]; e?: string | string[] }>;
}) {
  const params = await searchParams;
  const rawTask = firstParam(params.task);
  const taskId = isUuid(rawTask) ? rawTask : null;
  const invalidTask = Boolean(rawTask) && !taskId;
  const rawRun = firstParam(params.run);
  const runId = isUuid(rawRun) ? rawRun : null;
  const invalidRun = Boolean(rawRun) && !runId;
  const jar = await cookies();
  const lang = parseLang(jar.get(LANG_COOKIE)?.value);
  const auth = authConfigFromEnv();
  const session = verifySession(jar.get(SESSION_COOKIE)?.value, { secret: auth.sessionSecret ?? '' });
  if (!session.valid) redirect('/world/login');

  // A database that cannot be read is a state this page draws, not an exception it throws.
  const state = await loadConsoleState({ taskId, runId, lang, repository: () => sharedRepository() });
  const view = state.status === 'ready' ? state.view : null;
  const code = firstParam(params.e);
  const message = code ? ERRORS[code] : undefined;
  const employeeName = new Map((view?.employees ?? []).map((employee) => [employee.id, employee.name]));
  const run = view?.selectedRun ?? null;
  const steps = view?.runTasks ?? [];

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
          {invalidRun ? <p className="world-alert" role="alert">{t(lang, 'invalidRunId')}</p> : null}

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
              <h2>{t(lang, 'newBrief')}</h2>
              <form className="world-form" action="/api/world/runs" method="post">
                <label className="world-field">
                  <span>{t(lang, 'titleLabel')}</span>
                  <input type="text" name="title" maxLength={120} required placeholder={t(lang, 'titleHint')} />
                </label>
                <label className="world-field">
                  <span>{t(lang, 'briefLabel')}</span>
                  <textarea name="brief" rows={6} maxLength={4000} required placeholder={t(lang, 'briefHint')} />
                </label>
                <button className="world-button" type="submit">{t(lang, 'runTask')}</button>
                <p className="world-note">
                  {t(lang, 'runEstimate')
                    .replace('{steps}', formatNumber(lang, DEFAULT_MAX_STEPS))
                    .replace('{minutes}', formatNumber(lang, runEstimate().minutes))
                    .replace('{usd}', runEstimate().usd.toFixed(3))}
                </p>
              </form>
            </section>

            <section className="world-panel">
              <h2>{t(lang, 'recentRuns')}</h2>
              {view.runs.length === 0 ? (
                <p className="world-empty">{t(lang, 'emptyRuns')}</p>
              ) : (
                <ul className="world-list">
                  {view.runs.map((entry) => (
                    <li key={entry.id} className={run?.id === entry.id ? 'is-selected' : undefined}>
                      <a href={`/world?run=${encodeURIComponent(entry.id)}`}>
                        <span className="world-task-title">{entry.title}</span>
                        <span className={`world-badge world-badge-${entry.status}`}>{statusLabel(lang, entry.status)}</span>
                        <span className="world-task-meta">
                          {verdictLabel(lang, entry.verdict)} · {formatUsd(lang, entry.costUsd)}
                        </span>
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {view.tasks.length > 0 ? (
              <section className="world-panel">
                <h2>{t(lang, 'legacyTasks')}</h2>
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
              </section>
            ) : null}

            {run ? (
              <section className="world-panel world-wide">
                <h2>{run.title}</h2>
                <dl className="world-facts">
                  <div><dt>{t(lang, 'status')}</dt><dd>{statusLabel(lang, run.status)}</dd></div>
                  <div><dt>{t(lang, 'runVerdict')}</dt><dd>{verdictLabel(lang, run.verdict)}</dd></div>
                  <div><dt>{t(lang, 'runCost')}</dt><dd>{formatUsd(lang, run.costUsd)}</dd></div>
                  <div><dt>{t(lang, 'tokens')}</dt><dd>{formatNumber(lang, run.tokensIn)} / {formatNumber(lang, run.tokensOut)}</dd></div>
                </dl>
                {run.plan ? (
                  <>
                    <h3>{t(lang, 'runGoal')}</h3>
                    <p className="world-note">{run.plan.goal}</p>
                    {run.plan.source === 'fallback' ? <p className="world-alert">{t(lang, 'runPlanFallback')}</p> : null}
                    <h3>{t(lang, 'runSteps')}</h3>
                    <table className="world-table">
                      <thead>
                        <tr>
                          <th>#</th>
                          <th>{t(lang, 'stepKind')}</th>
                          <th>{t(lang, 'status')}</th>
                          <th>{t(lang, 'stepVerdict')}</th>
                          <th>{t(lang, 'cost')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {steps.map((task, index) => (
                          <tr key={task.id}>
                            <td>{formatNumber(lang, index + 1)}</td>
                            <td>
                              {kindLabel(lang, task.kind)} · {employeeName.get(task.employeeId) ?? task.employeeId.slice(0, 8)}
                              <br />
                              <span className="world-task-meta">{task.title}</span>
                            </td>
                            <td><span className={`world-badge world-badge-${task.status}`}>{statusLabel(lang, task.status)}</span></td>
                            <td>
                              {verdictLabel(lang, task.verdict)}
                              {task.reviewNotes ? <><br /><span className="world-task-meta">{task.reviewNotes}</span></> : null}
                            </td>
                            <td>{formatUsd(lang, task.costUsd)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </>
                ) : null}
                {run.status === 'succeeded' && run.output ? (
                  <>
                    <h3>{t(lang, 'runReport')}</h3>
                    <pre className="world-output">{run.output}</pre>
                  </>
                ) : null}
                {run.error ? (
                  <>
                    <h3>{t(lang, 'errorLabel')}</h3>
                    <p className="world-alert">{run.error}</p>
                  </>
                ) : null}
              </section>
            ) : null}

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
