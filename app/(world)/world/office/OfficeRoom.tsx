'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { ConsoleFailure } from '@/lib/world/diagnostics';
import { FAILURE_COPY } from '@/lib/world/failures';
import { formatUsd, statusLabel, t, type WorldLang } from '@/lib/world/i18n';
import type { OfficeEmployee, OfficeView } from '@/lib/world/office';
import { OWNER_ID, createOfficeScene } from './office-scene.js';
import { departmentLabel, lookFor, roleLabel } from './roster';

/** How often the room asks the database what changed. A run takes tens of seconds; four is plenty. */
const POLL_MS = 4000;

type SceneHandle = {
  apply(entries: Record<string, { state: string; label: string }>): void;
  setLang(lang: WorldLang): void;
  focus(id: string | null): void;
  resize(): void;
  dispose(): void;
};

type Payload =
  | { ok: true; view: OfficeView }
  | { ok: false; reason: 'unauthenticated' | 'no_database' }
  | { ok: false; reason: 'failed'; failure: ConsoleFailure };

/** A monthly ceiling is a round number: four decimals on it is noise. */
function formatBudget(lang: WorldLang, value: number): string {
  return `$${new Intl.NumberFormat(lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value)}`;
}

const STATE_WORD = {
  idle: 'officeIdle',
  thinking: 'officeThinking',
  working: 'officeWorking',
  done: 'officeDone',
  failed: 'officeFailed',
} as const;

/**
 * The floor, once it is on screen.
 *
 * The server draws the first frame; this component keeps it true. It polls the
 * state route, hands the result to the scene, and draws the two pieces of HTML
 * the 3D room cannot: the dock of names and the panel for one person. Both read
 * the same `OfficeView` the room does, so a panel can never disagree with the
 * character standing behind it.
 */
export default function OfficeRoom({ lang, initial }: { lang: WorldLang; initial: OfficeView }) {
  const [view, setView] = useState<OfficeView>(initial);
  const [failure, setFailure] = useState<ConsoleFailure | null>(null);
  const [stale, setStale] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [paused, setPaused] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sceneRef = useRef<SceneHandle | null>(null);
  const selectRef = useRef<(id: string | null) => void>(() => {});

  selectRef.current = (id: string | null) => setSelectedId(id);

  // The room is built once. Rebuilding it on every poll would restart the walk-in
  // and throw away the camera the owner just moved.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const scene = createOfficeScene(canvas, {
      lang,
      employees: initial.employees.map((employee) => ({
        id: employee.id,
        slug: employee.slug,
        name: employee.name,
        nameAr: employee.nameAr,
      })),
      onSelect: (id: string | null) => selectRef.current(id),
    }) as SceneHandle;
    sceneRef.current = scene;
    return () => {
      scene.dispose();
      sceneRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // One state per person, straight from the rows the server read.
  useEffect(() => {
    const entries: Record<string, { state: string; label: string }> = {};
    for (const employee of view.employees) {
      entries[employee.id] = {
        state: employee.state,
        label: employee.state === 'idle' ? '' : employee.task?.title ?? '',
      };
    }
    sceneRef.current?.apply(entries);
  }, [view]);

  // A person on screen or in the dock is worth a closer look: the camera eases
  // to them while their panel is open, and returns to the room when it closes.
  useEffect(() => {
    sceneRef.current?.focus(selectedId);
  }, [selectedId]);

  useEffect(() => {
    let stopped = false;
    let timer = 0;

    const tick = async () => {
      if (stopped) return;
      if (typeof document !== 'undefined' && document.hidden) {
        setPaused(true);
        timer = window.setTimeout(tick, POLL_MS);
        return;
      }
      setPaused(false);
      try {
        const response = await fetch('/api/world/office', { cache: 'no-store', headers: { accept: 'application/json' } });
        const payload = (await response.json()) as Payload;
        if (stopped) return;
        if (payload.ok) {
          setView(payload.view);
          setFailure(null);
          setStale(false);
        } else if (payload.reason === 'unauthenticated') {
          window.location.assign('/world/login');
          return;
        } else if (payload.reason === 'failed') {
          setFailure(payload.failure);
        } else {
          setFailure(null);
        }
      } catch {
        // The route itself did not answer: keep the last true frame and say so.
        if (!stopped) setStale(true);
      }
      if (!stopped) timer = window.setTimeout(tick, POLL_MS);
    };

    timer = window.setTimeout(tick, POLL_MS);
    const onVisible = () => {
      if (!document.hidden) {
        window.clearTimeout(timer);
        void tick();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  const selected = useMemo(
    () => view.employees.find((employee) => employee.id === selectedId) ?? null,
    [view, selectedId],
  );

  /* MY is the owner, not a row: his panel is drawn from the dictionary, never
     from the roster, so it cannot claim a department or a budget he does not have. */
  const isOwner = selectedId === OWNER_ID;

  const nameOf = (employee: OfficeEmployee) => (lang === 'ar' ? employee.nameAr || employee.name : employee.name);

  return (
    <div className="office-stage">
      <canvas ref={canvasRef} className="office-canvas" aria-label={t(lang, 'officeTitle')} />

      <div className="office-top">
        <p className="office-hint">
          {t(lang, 'officeHint')}
          <span className="office-walk-hint">{t(lang, 'officeWalk')}</span>
        </p>
        <div className="office-top-right">
          <button
            type="button"
            className={`office-owner${isOwner ? ' is-selected' : ''}`}
            onClick={() => setSelectedId(OWNER_ID)}
          >
            <span className="office-owner-dot" aria-hidden="true" />
            {t(lang, 'ownerChip')}
          </button>
          <p className={`office-pill${paused ? ' is-paused' : ''}`}>
            <span className="office-pill-dot" aria-hidden="true" />
            {paused ? t(lang, 'officePaused') : t(lang, 'officeLive')}
          </p>
        </div>
      </div>

      {failure ? (
        <div className="office-overlay" role="alert">
          <div className="office-overlay-card">
            <h2>{t(lang, FAILURE_COPY[failure.kind].title)}</h2>
            <p className="world-note">{t(lang, FAILURE_COPY[failure.kind].body)}</p>
            <dl className="world-facts">
              {failure.target ? (
                <div><dt>{t(lang, 'databaseTarget')}</dt><dd dir="ltr">{failure.target}</dd></div>
              ) : null}
              {failure.code ? (
                <div><dt>{t(lang, 'errorCode')}</dt><dd dir="ltr">{failure.code}</dd></div>
              ) : null}
            </dl>
            <p className="world-empty">{t(lang, 'failureLogHint')}</p>
          </div>
        </div>
      ) : null}

      {stale && !failure ? <p className="office-stale">{t(lang, 'officeStale')}</p> : null}

      <ul className="office-dock">
        {view.employees.map((employee) => (
          <li key={employee.id}>
            <button
              type="button"
              className={`office-card${selectedId === employee.id ? ' is-selected' : ''}`}
              onClick={() => setSelectedId(employee.id)}
            >
              <span className="office-card-top">
                <span className="office-dot" style={{ background: lookFor(employee.slug).hex }} aria-hidden="true" />
                <span className="office-card-name">{nameOf(employee)}</span>
                <span className={`office-state office-state-${employee.state}`}>
                  {t(lang, STATE_WORD[employee.state])}
                </span>
              </span>
              <span className="office-card-task">
                {employee.state === 'idle' ? t(lang, 'officeWaiting') : employee.task?.title ?? t(lang, 'officeWaiting')}
              </span>
            </button>
          </li>
        ))}
      </ul>

      {isOwner ? (
        <aside className="office-panel is-owner" aria-live="polite">
          <div className="office-panel-head">
            <div>
              <h2>MY</h2>
              <p className="office-panel-role">{t(lang, 'ownerRole')}</p>
            </div>
            <button
              type="button"
              className="office-panel-close"
              onClick={() => setSelectedId(null)}
              aria-label={t(lang, 'officeClose')}
            >
              ×
            </button>
          </div>

          <p className="office-owner-badge">{t(lang, 'ownerWord')}</p>
          <p className="office-owner-note">{t(lang, 'ownerNote')}</p>

          <dl className="world-facts office-panel-facts">
            <div><dt>{t(lang, 'ownerWhere')}</dt><dd>{t(lang, 'ownerOffice')}</dd></div>
            <div><dt>{t(lang, 'ownerRoster')}</dt><dd>{t(lang, 'ownerRosterValue')}</dd></div>
          </dl>
        </aside>
      ) : null}

      {selected ? (
        <aside className="office-panel" aria-live="polite">
          <div className="office-panel-head">
            <div>
              <h2>{nameOf(selected)}</h2>
              <p className="office-panel-role">{roleLabel(lang, selected.role)}</p>
            </div>
            <button
              type="button"
              className="office-panel-close"
              onClick={() => setSelectedId(null)}
              aria-label={t(lang, 'officeClose')}
            >
              ×
            </button>
          </div>

          <p className={`office-state office-state-${selected.state} office-panel-state`}>
            {t(lang, STATE_WORD[selected.state])}
            {selected.task && selected.state !== 'idle' ? ` · ${selected.task.title}` : ''}
          </p>

          <dl className="world-facts office-panel-facts">
            <div><dt>{t(lang, 'panelDepartment')}</dt><dd>{departmentLabel(lang, selected.department)}</dd></div>
            <div><dt>{t(lang, 'panelLanguage')}</dt><dd>{selected.language === 'ar' ? t(lang, 'langArabic') : t(lang, 'langEnglish')}</dd></div>
            <div>
              <dt>{t(lang, 'panelSpent')}</dt>
              <dd>
                {formatUsd(lang, selected.spentMonthUsd)}
                <span className="office-panel-budget"> / {formatBudget(lang, selected.monthlyBudgetUsd)}</span>
              </dd>
            </div>
          </dl>

          <h3>{t(lang, 'panelRecent')}</h3>
          {selected.recent.length === 0 ? (
            <p className="world-empty">{t(lang, 'panelNoTasks')}</p>
          ) : (
            <ul className="office-panel-list">
              {selected.recent.map((task) => (
                <li key={task.id}>
                  <a href={`/world?task=${encodeURIComponent(task.id)}`}>
                    <span className="office-panel-task">{task.title}</span>
                    <span className={`world-badge world-badge-${task.status}`}>{statusLabel(lang, task.status)}</span>
                    <span className="office-panel-meta">{formatUsd(lang, task.costUsd)}</span>
                  </a>
                </li>
              ))}
            </ul>
          )}
        </aside>
      ) : null}
    </div>
  );
}
