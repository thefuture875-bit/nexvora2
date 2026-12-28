import { authConfigFromEnv, callerKey, createSession, LoginThrottle, requireSession, SESSION_COOKIE, verifyPassword, type AuthConfig } from './auth.ts';
import { classifyDatabaseError, databaseTarget, redactCredentials, type ConsoleFailure } from './diagnostics.ts';
import { parseLang, type WorldLang } from './i18n.ts';
import { isUuid } from './ids.ts';
import { STALE_TASK_MS, STALE_TASK_REASON, isRetryable } from './lifecycle.ts';
import type { WorldRepository } from './repository.ts';
import { runBrief } from './run-brief.ts';
import { runTask } from './run-task.ts';
import type { Employee, LlmCall, Run, Task } from './types.ts';

export const WORLD_HOME = '/world';
export const LOGIN_PATH = '/world/login';
export const MAX_TITLE = 120;
export const MAX_BRIEF = 4000;
/** A run the owner asks to be longer: bounded by what the function can finish in. */
export const MAX_RUN_STEPS = 6;
export const MAX_RUN_MINUTES = 4.5;

export type ConsoleDeps = {
  /** Null when no database is configured, which the page explains instead of crashing. */
  repository: WorldRepository | null;
  auth: AuthConfig;
  now?: () => Date;
  throttle?: LoginThrottle;
  fetch?: typeof fetch;
  env?: Record<string, string | undefined>;
  timeoutMs?: number;
  log?: (line: string) => void;
};

export type ConsoleView = {
  lang: WorldLang;
  /** The last few briefs, newest first: each one is a plan, its steps and a report. */
  runs: Run[];
  /** Tasks created on their own, before runs existed, or by the single-task route. */
  tasks: Task[];
  employees: Employee[];
  selected: Task | null;
  selectedRun: Run | null;
  /** The steps of the selected run, oldest first, with their verdicts. */
  runTasks: Task[];
  calls: LlmCall[];
};

const sharedThrottle = new LoginThrottle();

function seeOther(location: string, headers: Record<string, string> = {}): Response {
  return new Response(null, { status: 303, headers: { location, ...headers } });
}

function cookieHeader(value: string, options: { maxAge: number; secure: boolean }): string {
  const parts = [`${SESSION_COOKIE}=${value}`, 'Path=/', 'HttpOnly', 'SameSite=Lax', `Max-Age=${options.maxAge}`];
  if (options.secure) parts.push('Secure');
  return parts.join('; ');
}

/** Read the form once: a request body can only be consumed a single time. */
async function formValues(request: Request): Promise<Record<string, string>> {
  const type = request.headers.get('content-type') ?? '';
  if (!/^(application\/x-www-form-urlencoded|multipart\/form-data)/i.test(type)) return {};
  try {
    const form = await new Response(request.body, { headers: { 'content-type': type } }).formData();
    const values: Record<string, string> = {};
    for (const [name, value] of form.entries()) {
      if (typeof value === 'string') values[name] = value;
    }
    return values;
  } catch {
    return {};
  }
}

/** Sign in. One password, checked against the hash in the environment; the cookie only carries an expiry. */
export async function handleLogin(request: Request, deps: ConsoleDeps): Promise<Response> {
  if (request.method !== 'POST') return new Response('Method not allowed', { status: 405, headers: { allow: 'POST' } });
  const { passwordHash, sessionSecret, ttlHours } = deps.auth;
  if (!passwordHash || !sessionSecret) return seeOther(`${LOGIN_PATH}?e=unconfigured`);

  const throttle = deps.throttle ?? sharedThrottle;
  const now = deps.now ?? (() => new Date());
  const key = callerKey(request);
  if (throttle.blocked(key, now().getTime())) return seeOther(`${LOGIN_PATH}?e=throttled`);

  const password = (await formValues(request)).password ?? '';
  if (!password || !verifyPassword(password, passwordHash)) {
    throttle.fail(key, now().getTime());
    return seeOther(`${LOGIN_PATH}?e=bad`);
  }
  throttle.clear(key);

  const session = createSession({ secret: sessionSecret, now: now(), ttlHours });
  const secure = new URL(request.url).protocol === 'https:';
  return seeOther(WORLD_HOME, { 'set-cookie': cookieHeader(session.value, { maxAge: session.maxAge, secure }) });
}

export async function handleLogout(request: Request): Promise<Response> {
  if (request.method !== 'POST') return new Response('Method not allowed', { status: 405, headers: { allow: 'POST' } });
  const secure = new URL(request.url).protocol === 'https:';
  return seeOther(LOGIN_PATH, { 'set-cookie': cookieHeader('', { maxAge: 0, secure }) });
}

/**
 * Take one brief from the owner and run it as a whole piece of work: a plan, the
 * steps, a review of each step, and a report. This is the console's form now.
 *
 * The run is created first and then executed, so a failure mid-run still leaves a
 * record the owner can open, with the steps that did finish and the reason the
 * rest did not.
 */
export async function handleCreateRun(request: Request, deps: ConsoleDeps): Promise<Response> {
  if (request.method !== 'POST') return new Response('Method not allowed', { status: 405, headers: { allow: 'POST' } });

  const now = deps.now ?? (() => new Date());
  const session = requireSession(request, { secret: deps.auth.sessionSecret ?? '', now: now() });
  if (!session.valid) return seeOther(`${LOGIN_PATH}?e=session`);
  if (!deps.repository) return seeOther(`${WORLD_HOME}?e=nodb`);

  const values = await formValues(request);
  const title = (values.title ?? '').trim().slice(0, MAX_TITLE);
  const brief = (values.brief ?? '').trim().slice(0, MAX_BRIEF);
  if (!title || !brief) return seeOther(`${WORLD_HOME}?e=invalid`);

  // A brief can ask for a longer run than the default: more steps, and the clock
  // that goes with them, still inside the function's own limit.
  const askedSteps = Math.trunc(Number(values.steps ?? ''));
  const maxSteps = Number.isFinite(askedSteps) && askedSteps > 0 ? Math.min(askedSteps, MAX_RUN_STEPS) : undefined;
  const askedMinutes = Number(values.minutes ?? '');
  const maxRunMs =
    Number.isFinite(askedMinutes) && askedMinutes > 0 ? Math.round(Math.min(askedMinutes, MAX_RUN_MINUTES) * 60_000) : undefined;

  let run: Run | null = null;
  try {
    const employees = await deps.repository.listEmployees();
    if (!employees.some((employee) => employee.status === 'active')) return seeOther(`${WORLD_HOME}?e=noemployee`);
    run = await deps.repository.createRun({ title, brief });
    const outcome = await runBrief(run.id, {
      repository: deps.repository,
      fetch: deps.fetch ?? globalThis.fetch,
      env: deps.env,
      now: deps.now,
      timeoutMs: deps.timeoutMs,
      maxSteps,
      maxRunMs,
    });
    return seeOther(`${WORLD_HOME}?run=${encodeURIComponent(outcome.run?.id ?? run.id)}`);
  } catch (error) {
    const failure = classifyDatabaseError(error, databaseTarget(deps.env ?? process.env));
    (deps.log ?? ((line: string) => console.error(line)))(
      `[world] run not written: kind=${failure.kind} code=${failure.code ?? 'none'} target=${failure.target ?? 'unknown'} :: ${failure.detail}`,
    );
    return seeOther(run ? `${WORLD_HOME}?run=${encodeURIComponent(run.id)}&e=db` : `${WORLD_HOME}?e=db`);
  }
}

/**
 * Create a task and run it, in one request, for the owner only.
 *
 * Every refusal is a redirect back to a page that says what happened, because
 * this is a form: a JSON error would leave the owner staring at a blank tab.
 */
export async function handleCreateTask(request: Request, deps: ConsoleDeps): Promise<Response> {
  if (request.method !== 'POST') return new Response('Method not allowed', { status: 405, headers: { allow: 'POST' } });

  const now = deps.now ?? (() => new Date());
  const session = requireSession(request, { secret: deps.auth.sessionSecret ?? '', now: now() });
  if (!session.valid) return seeOther(`${LOGIN_PATH}?e=session`);
  if (!deps.repository) return seeOther(`${WORLD_HOME}?e=nodb`);

  const values = await formValues(request);
  const title = (values.title ?? '').trim().slice(0, MAX_TITLE);
  const brief = (values.brief ?? '').trim().slice(0, MAX_BRIEF);
  if (!title || !brief) return seeOther(`${WORLD_HOME}?e=invalid`);

  // A database that refuses the read or the write is the same class of problem: the
  // owner gets a page that says so, never a 500 with nothing in it.
  let task: Task | null = null;
  try {
      // A run whose instance died is closed before the next one starts, so the
      // office stops showing it as work in progress.
      const recovered = await deps.repository.recoverStaleRunning(new Date(now().getTime() - STALE_TASK_MS), STALE_TASK_REASON);
      if (recovered.length) {
        (deps.log ?? ((line: string) => console.error(line)))(`[world] recovered ${recovered.length} abandoned run(s) before creating a task`);
      }
      const employee = (await deps.repository.listEmployees()).find((entry) => entry.status === 'active');
    if (!employee) return seeOther(`${WORLD_HOME}?e=noemployee`);
    task = await deps.repository.createTask({ employeeId: employee.id, title, brief });
    const outcome = await runTask(task.id, {
      repository: deps.repository,
      fetch: deps.fetch ?? globalThis.fetch,
      env: deps.env,
      now: deps.now,
      timeoutMs: deps.timeoutMs,
    });
    return seeOther(`${WORLD_HOME}?task=${encodeURIComponent(outcome.task?.id ?? task.id)}`);
  } catch (error) {
    const failure = classifyDatabaseError(error, databaseTarget(deps.env ?? process.env));
    (deps.log ?? ((line: string) => console.error(line)))(
      `[world] task not written: kind=${failure.kind} code=${failure.code ?? 'none'} target=${failure.target ?? 'unknown'} :: ${failure.detail}`,
    );
    return seeOther(task ? `${WORLD_HOME}?task=${encodeURIComponent(task.id)}&e=db` : `${WORLD_HOME}?e=db`);
  }
}

function logFailure(action: string, error: unknown, deps: ConsoleDeps): void {
  const failure = classifyDatabaseError(error, databaseTarget(deps.env ?? process.env));
  (deps.log ?? ((line: string) => console.error(line)))(
    `[world] task action ${action || 'unknown'} failed: kind=${failure.kind} code=${failure.code ?? 'none'} target=${failure.target ?? 'unknown'} :: ${failure.detail}`,
  );
}

/**
 * Cancel or retry one task, for the owner only.
 *
 * A retry creates a new task that points back at the old one and runs it; the
 * old row keeps its result and its calls, so the history says what was tried.
 * Cancelling a run whose model call is already in flight cannot stop that call
 * in another instance: it stops the record, and the result is discarded.
 */
export async function handleTaskAction(request: Request, deps: ConsoleDeps, taskId: string): Promise<Response> {
  if (request.method !== 'POST') return new Response('Method not allowed', { status: 405, headers: { allow: 'POST' } });

  const now = deps.now ?? (() => new Date());
  const session = requireSession(request, { secret: deps.auth.sessionSecret ?? '', now: now() });
  if (!session.valid) return seeOther(`${LOGIN_PATH}?e=session`);
  if (!deps.repository) return seeOther(`${WORLD_HOME}?e=nodb`);
  if (!isUuid(taskId)) return seeOther(`${WORLD_HOME}?e=invalid`);
  const repository = deps.repository;
  const back = `${WORLD_HOME}?task=${encodeURIComponent(taskId)}`;

  const action = ((await formValues(request)).action ?? '').trim();
  try {
    if (action === 'cancel') {
      await repository.cancelTask(taskId, 'cancelled by owner');
      return seeOther(back);
    }
    if (action !== 'retry') return seeOther(`${WORLD_HOME}?e=invalid`);

    const original = await repository.getTask(taskId);
    if (!original) return seeOther(`${WORLD_HOME}?e=notfound`);
    if (!isRetryable(original.status)) return seeOther(`${back}&e=notretryable`);

    const retry = await repository.createTask({
      employeeId: original.employeeId,
      title: original.title,
      brief: original.brief,
      input: original.input,
      retryOf: original.id,
    });
    const outcome = await runTask(retry.id, {
      repository,
      fetch: deps.fetch ?? globalThis.fetch,
      env: deps.env,
      now: deps.now,
      timeoutMs: deps.timeoutMs,
    });
    return seeOther(`${WORLD_HOME}?task=${encodeURIComponent(outcome.task?.id ?? retry.id)}`);
  } catch (error) {
    logFailure(action, error, deps);
    return seeOther(`${back}&e=db`);
  }
}

/** Close runs whose instance died, for the owner only; the same rule task creation applies. */
export async function handleRecover(request: Request, deps: ConsoleDeps): Promise<Response> {
  if (request.method !== 'POST') return new Response('Method not allowed', { status: 405, headers: { allow: 'POST' } });

  const now = deps.now ?? (() => new Date());
  const session = requireSession(request, { secret: deps.auth.sessionSecret ?? '', now: now() });
  if (!session.valid) return seeOther(`${LOGIN_PATH}?e=session`);
  if (!deps.repository) return seeOther(`${WORLD_HOME}?e=nodb`);

  try {
    const recovered = await deps.repository.recoverStaleRunning(new Date(now().getTime() - STALE_TASK_MS), STALE_TASK_REASON);
    (deps.log ?? ((line: string) => console.error(line)))(`[world] maintenance recovered ${recovered.length} abandoned run(s)`);
    return seeOther(`${WORLD_HOME}?e=recovered`);
  } catch (error) {
    logFailure('recover', error, deps);
    return seeOther(`${WORLD_HOME}?e=db`);
  }
}

/** Everything the console page draws, assembled in one place so it can be tested without a browser. */
export async function loadConsole(
  repository: WorldRepository,
  options: { taskId?: string | null; runId?: string | null; lang?: string | null } = {},
): Promise<ConsoleView> {
  const lang = parseLang(options.lang);
  const taskId = isUuid(options.taskId) ? options.taskId : null;
  const runId = isUuid(options.runId) ? options.runId : null;
  const [runs, allTasks, employees] = await Promise.all([
    repository.listRuns(10),
    repository.listTasks({ limit: 40 }),
    repository.listEmployees(),
  ]);
  const tasks = allTasks.filter((task) => task.runId === null).slice(0, 10);
  const selected = taskId ? await repository.getTask(taskId) : null;
  const selectedRun = runId ? await repository.getRun(runId) : null;
  const runTasks = selectedRun ? await repository.listRunTasks(selectedRun.id) : [];
  const calls = selected ? await repository.listLlmCalls(selected.id) : [];
  return { lang, runs, tasks, employees, selected, selectedRun, runTasks, calls };
}

/** What the page draws: the console, the "no database" state, or the reason the read failed. */
export type ConsoleState =
  | { status: 'ready'; view: ConsoleView }
  | { status: 'no_database' }
  | { status: 'failed'; failure: ConsoleFailure };

export type ConsoleStateOptions = {
  taskId?: string | null;
  runId?: string | null;
  lang?: string | null;
  /** A thunk, because building the repository can throw too (an unreadable connection string). */
  repository: () => WorldRepository | null;
  env?: Record<string, string | undefined>;
  log?: (line: string) => void;
};

/**
 * The console state, with a failed read turned into something the page can draw.
 *
 * The alternative, which this replaces, is what the owner saw in production: a
 * thrown query error inside a server component becomes a 500 with a digest and
 * no explanation. The reason goes to the deployment log with its code, and the
 * page says the same thing in plain words in both languages.
 */
export async function loadConsoleState(options: ConsoleStateOptions): Promise<ConsoleState> {
  const env = options.env ?? process.env;
  const target = databaseTarget(env);
  try {
    const repository = options.repository();
    if (!repository) return { status: 'no_database' };
    const view = await loadConsole(repository, { taskId: options.taskId, runId: options.runId, lang: options.lang });
    return { status: 'ready', view };
  } catch (error) {
    const failure = classifyDatabaseError(error, target);
    const stack = error instanceof Error && error.stack ? `\n${redactCredentials(error.stack)}` : '';
    (options.log ?? ((line: string) => console.error(line)))(
      `[world] console could not read the database: kind=${failure.kind} code=${failure.code ?? 'none'} target=${failure.target ?? 'unknown'} :: ${failure.detail}${stack}`,
    );
    return { status: 'failed', failure };
  }
}

/** The page's dependency bundle from the environment, so a route or page needs one line. */
export function consoleDepsFromEnv(
  repository: WorldRepository | null,
  env: Record<string, string | undefined> = process.env,
): ConsoleDeps {
  return { repository, auth: authConfigFromEnv(env), env };
}
