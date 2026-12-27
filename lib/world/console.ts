import { authConfigFromEnv, callerKey, createSession, LoginThrottle, requireSession, SESSION_COOKIE, verifyPassword, type AuthConfig } from './auth.ts';
import { parseLang, type WorldLang } from './i18n.ts';
import type { WorldRepository } from './repository.ts';
import { runTask } from './run-task.ts';
import type { Employee, LlmCall, Task } from './types.ts';

export const WORLD_HOME = '/world';
export const LOGIN_PATH = '/world/login';
export const MAX_TITLE = 120;
export const MAX_BRIEF = 4000;

export type ConsoleDeps = {
  /** Null when no database is configured, which the page explains instead of crashing. */
  repository: WorldRepository | null;
  auth: AuthConfig;
  now?: () => Date;
  throttle?: LoginThrottle;
  fetch?: typeof fetch;
  env?: Record<string, string | undefined>;
  timeoutMs?: number;
};

export type ConsoleView = {
  lang: WorldLang;
  tasks: Task[];
  employees: Employee[];
  selected: Task | null;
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

  const employee = (await deps.repository.listEmployees()).find((entry) => entry.status === 'active');
  if (!employee) return seeOther(`${WORLD_HOME}?e=noemployee`);

  const task = await deps.repository.createTask({ employeeId: employee.id, title, brief });
  const outcome = await runTask(task.id, {
    repository: deps.repository,
    fetch: deps.fetch ?? globalThis.fetch,
    env: deps.env,
    now: deps.now,
    timeoutMs: deps.timeoutMs,
  });
  return seeOther(`${WORLD_HOME}?task=${encodeURIComponent(outcome.task?.id ?? task.id)}`);
}

/** Everything the console page draws, assembled in one place so it can be tested without a browser. */
export async function loadConsole(
  repository: WorldRepository,
  options: { taskId?: string | null; lang?: string | null } = {},
): Promise<ConsoleView> {
  const lang = parseLang(options.lang);
  const tasks = await repository.listTasks({ limit: 10 });
  const selected = options.taskId ? await repository.getTask(options.taskId) : null;
  const calls = selected ? await repository.listLlmCalls(selected.id) : [];
  const employees = await repository.listEmployees();
  return { lang, tasks, employees, selected, calls };
}

/** The page's dependency bundle from the environment, so a route or page needs one line. */
export function consoleDepsFromEnv(
  repository: WorldRepository | null,
  env: Record<string, string | undefined> = process.env,
): ConsoleDeps {
  return { repository, auth: authConfigFromEnv(env), env };
}
