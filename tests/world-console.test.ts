import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LoginThrottle, createSession, hashPassword, SESSION_COOKIE } from '../lib/world/auth.ts';
import { handleCreateTask, handleLogin, handleLogout, handleRecover, handleTaskAction, loadConsole } from '../lib/world/console.ts';
import { MemoryWorldRepository } from '../lib/world/repository-memory.ts';
import { SEED_EMPLOYEES } from '../lib/world/seed.ts';
import { STALE_TASK_MS, STALE_TASK_REASON } from '../lib/world/lifecycle.ts';

const SECRET = 's'.repeat(40);
const PASSWORD = 'a long enough owner password';
const auth = { passwordHash: hashPassword(PASSWORD), sessionSecret: SECRET, ttlHours: 24 };
const now = new Date('2026-12-27T09:00:00.000Z');
const cookieValue = () => createSession({ secret: SECRET, now }).value;

const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const geminiOk = (text = 'the plan') => reply({ candidates: [{ content: { parts: [{ text }] } }], usageMetadata: { promptTokenCount: 1000, candidatesTokenCount: 500 } });

const form = (path: string, fields: Record<string, string>, session?: string) =>
  new Request(`http://world.test${path}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/x-www-form-urlencoded',
      ...(session ? { cookie: `${SESSION_COOKIE}=${session}` } : {}),
    },
    body: new URLSearchParams(fields),
  });

async function fixture() {
  const repository = new MemoryWorldRepository(SEED_EMPLOYEES);
  const employee = await repository.getEmployeeBySlug('ceo');
  assert.ok(employee);
  return { repository, employee };
}

test('the right password signs in and sets a hardened cookie', async () => {
  const response = await handleLogin(form('/api/world/login', { password: PASSWORD }), { repository: null, auth, now: () => now, throttle: new LoginThrottle() });
  assert.equal(response.status, 303);
  assert.equal(response.headers.get('location'), '/world');
  const cookie = response.headers.get('set-cookie') ?? '';
  assert.match(cookie, new RegExp(`^${SESSION_COOKIE}=v1\\.\\d+\\.[A-Za-z0-9_-]+`));
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Lax/);
  assert.match(cookie, /Path=\//);
  assert.match(cookie, /Max-Age=86400/);
  assert.doesNotMatch(cookie, /Secure/, 'plain http in the test must not demand Secure');
});

test('a wrong password, a missing password or a missing config all refuse', async () => {
  const deps = { repository: null, auth, now: () => now, throttle: new LoginThrottle() };
  const wrong = await handleLogin(form('/api/world/login', { password: 'nope nope nope nope' }), deps);
  assert.equal(wrong.status, 303);
  assert.equal(wrong.headers.get('location'), '/world/login?e=bad');
  assert.equal(wrong.headers.get('set-cookie'), null);
  assert.equal((await handleLogin(form('/api/world/login', {}), deps)).headers.get('location'), '/world/login?e=bad');
  const unconfigured = await handleLogin(form('/api/world/login', { password: PASSWORD }), {
    repository: null,
    auth: { passwordHash: null, sessionSecret: null, ttlHours: 24 },
    now: () => now,
  });
  assert.equal(unconfigured.headers.get('location'), '/world/login?e=unconfigured');
  assert.equal((await handleLogin(new Request('http://world.test/api/world/login'), { repository: null, auth })).status, 405);
});

test('five wrong passwords throttle the caller', async () => {
  const throttle = new LoginThrottle(5, 15 * 60_000);
  const deps = { repository: null, auth, now: () => now, throttle };
  for (let attempt = 0; attempt < 5; attempt++) {
    await handleLogin(form('/api/world/login', { password: 'wrong password here' }), deps);
  }
  const blocked = await handleLogin(form('/api/world/login', { password: PASSWORD }), deps);
  assert.equal(blocked.headers.get('location'), '/world/login?e=throttled');
  assert.equal(blocked.headers.get('set-cookie'), null, 'the right password does not bypass the throttle');
});

test('signing out clears the cookie', async () => {
  const response = await handleLogout(form('/api/world/logout', {}));
  assert.equal(response.status, 303);
  assert.equal(response.headers.get('location'), '/world/login');
  assert.match(response.headers.get('set-cookie') ?? '', /Max-Age=0/);
});

test('creating a task without a session is refused and writes nothing', async () => {
  const { repository } = await fixture();
  const response = await handleCreateTask(form('/api/world/tasks', { title: 't', brief: 'b' }), { repository, auth, now: () => now });
  assert.equal(response.status, 303);
  assert.equal(response.headers.get('location'), '/world/login?e=session');
  assert.equal((await repository.listTasks()).length, 0, 'no task was created');
});

test('a tampered or expired cookie is refused like no cookie at all', async () => {
  const { repository } = await fixture();
  const good = cookieValue();
  const tampered = `${good.slice(0, -1)}${good.endsWith('A') ? 'B' : 'A'}`;
  const expired = createSession({ secret: SECRET, now: new Date('2026-12-01T00:00:00.000Z'), ttlHours: 1 }).value;
  for (const value of [tampered, expired]) {
    const response = await handleCreateTask(form('/api/world/tasks', { title: 't', brief: 'b' }, value), { repository, auth, now: () => now });
    assert.equal(response.headers.get('location'), '/world/login?e=session');
  }
  assert.equal((await repository.listTasks()).length, 0);
});

test('a valid session creates the task and runs it', async () => {
  const { repository, employee } = await fixture();
  let calls = 0;
  const fetchImpl = (async () => {
    calls++;
    return geminiOk('ship the console');
  }) as typeof fetch;
  const response = await handleCreateTask(form('/api/world/tasks', { title: 'Plan the week', brief: 'Ship Phase 0.' }, cookieValue()), {
    repository,
    auth,
    now: () => now,
    fetch: fetchImpl,
    env: { GEMINI_API_KEY: 'test-key' },
  });
  assert.equal(response.status, 303);
  const location = response.headers.get('location') ?? '';
  assert.match(location, /^\/world\?task=[0-9a-f-]{36}$/);
  const taskId = location.split('task=')[1];
  const task = await repository.getTask(taskId);
  assert.equal(task?.status, 'succeeded');
  assert.equal(task?.output, 'ship the console');
  assert.equal(task?.tokensIn, 1000);
  assert.equal(task?.costUsd, 0.002625);
  assert.equal(task?.employeeId, employee.id);
  assert.equal(calls, 1);
  assert.equal((await repository.listLlmCalls(taskId)).length, 1);
});

test('a run that fails still comes back to the console with the reason on the task', async () => {
  const { repository } = await fixture();
  const fetchImpl = (async () => reply({ error: 'bad request' }, 400)) as typeof fetch;
  const response = await handleCreateTask(form('/api/world/tasks', { title: 't', brief: 'b' }, cookieValue()), {
    repository,
    auth,
    now: () => now,
    fetch: fetchImpl,
    env: { GEMINI_API_KEY: 'test-key' },
  });
  const taskId = (response.headers.get('location') ?? '').split('task=')[1];
  const task = await repository.getTask(taskId);
  assert.equal(task?.status, 'failed');
  assert.match(task?.error ?? '', /400/);
});

test('an empty title, an empty brief and a missing database are each explained', async () => {
  const { repository } = await fixture();
  const deps = { repository, auth, now: () => now, fetch: (async () => geminiOk()) as typeof fetch, env: { GEMINI_API_KEY: 'k' } };
  assert.equal((await handleCreateTask(form('/api/world/tasks', { title: '  ', brief: 'b' }, cookieValue()), deps)).headers.get('location'), '/world?e=invalid');
  assert.equal((await handleCreateTask(form('/api/world/tasks', { title: 't', brief: ' ' }, cookieValue()), deps)).headers.get('location'), '/world?e=invalid');
  assert.equal((await handleCreateTask(form('/api/world/tasks', { title: 't', brief: 'b' }, cookieValue()), { ...deps, repository: null })).headers.get('location'), '/world?e=nodb');
  assert.equal((await repository.listTasks()).length, 0);
});

test('a company with no active employee says so instead of failing', async () => {
  const repository = new MemoryWorldRepository([{ ...SEED_EMPLOYEES[0], status: 'paused' }]);
  const response = await handleCreateTask(form('/api/world/tasks', { title: 't', brief: 'b' }, cookieValue()), { repository, auth, now: () => now });
  assert.equal(response.headers.get('location'), '/world?e=noemployee');
});

test('the console view carries the tasks, the selected task and its attempts', async () => {
  const { repository } = await fixture();
  const employee = await repository.getEmployeeBySlug('ceo');
  assert.ok(employee);
  const task = await repository.createTask({ employeeId: employee.id, title: 'Plan the week', brief: 'Ship Phase 0.' });
  await repository.claimTask(task.id);
  await repository.completeTask(task.id, { output: 'done', tokensIn: 10, tokensOut: 5, costUsd: 0.001 });
  await repository.recordLlmCall({
    taskId: task.id,
    employeeId: employee.id,
    provider: 'gemini',
    model: 'gemini-flash-latest',
    attempt: 1,
    tokensIn: 10,
    cachedTokens: 0,
    tokensOut: 5,
    costUsd: 0.001,
    latencyMs: 400,
    status: 'ok',
    error: null,
  });

  const view = await loadConsole(repository, { taskId: task.id, lang: 'ar' });
  assert.equal(view.lang, 'ar');
  assert.equal(view.tasks.length, 1);
  assert.equal(view.employees.length, SEED_EMPLOYEES.length);
  assert.equal(view.selected?.output, 'done');
  assert.equal(view.calls.length, 1);
  assert.equal(view.calls[0].latencyMs, 400);

  const plain = await loadConsole(repository);
  assert.equal(plain.lang, 'en');
  assert.equal(plain.selected, null);
  assert.equal(plain.calls.length, 0);
  assert.equal((await loadConsole(repository, { taskId: 'missing' })).selected, null);
});

test('a task that the database refuses redirects to a page that says so, not to a 500', async () => {
  const { repository } = await fixture();
  const lines: string[] = [];
  repository.listEmployees = async () => {
    throw Object.assign(new Error('relation "world_employees" does not exist'), { code: '42P01' });
  };
  const response = await handleCreateTask(
    form('/api/world/tasks', { title: 'Plan the week', brief: 'Ship Phase 0.' }, cookieValue()),
    { repository, auth, now: () => now, log: (line) => lines.push(line) },
  );
  assert.equal(response.status, 303);
  assert.equal(response.headers.get('location'), '/world?e=db');
  assert.equal(lines.length, 1);
  assert.match(lines[0], /kind=missing_tables code=42P01/);
});

test('a write that fails after the task exists keeps the task in the redirect', async () => {
  const { repository } = await fixture();
  repository.claimTask = async () => {
    throw Object.assign(new Error('connect ECONNREFUSED 10.0.0.1:5432'), { code: 'ECONNREFUSED' });
  };
  const response = await handleCreateTask(
    form('/api/world/tasks', { title: 'Plan the week', brief: 'Ship Phase 0.' }, cookieValue()),
    { repository, auth, now: () => now, log: () => {} },
  );
  assert.equal(response.status, 303);
  assert.match(String(response.headers.get('location')), /^\/world\?task=[0-9a-f-]{36}&e=db$/);
});

test('the owner cancels a task; a stranger, a GET and a malformed id are refused', async () => {
  const { repository, employee } = await fixture();
  const deps = { repository, auth, now: () => now };
  const task = await repository.createTask({ employeeId: employee.id, title: 't', brief: 'b' });
  const response = await handleTaskAction(form(`/api/world/tasks/${task.id}`, { action: 'cancel' }, cookieValue()), deps, task.id);
  assert.equal(response.status, 303);
  assert.equal(response.headers.get('location'), `/world?task=${task.id}`);
  assert.equal((await repository.getTask(task.id))?.status, 'cancelled');

  const second = await repository.createTask({ employeeId: employee.id, title: 't2', brief: 'b' });
  const anon = await handleTaskAction(form(`/api/world/tasks/${second.id}`, { action: 'cancel' }), { repository, auth, now: () => now }, second.id);
  assert.equal(anon.headers.get('location'), '/world/login?e=session');
  assert.equal((await repository.getTask(second.id))?.status, 'queued', 'a stranger changes nothing');

  const get = await handleTaskAction(new Request(`http://world.test/api/world/tasks/${second.id}`), deps, second.id);
  assert.equal(get.status, 405);

  const bad = await handleTaskAction(form('/api/world/tasks/abc', { action: 'cancel' }, cookieValue()), deps, 'abc');
  assert.equal(bad.headers.get('location'), '/world?e=invalid');
  const unknown = await handleTaskAction(form(`/api/world/tasks/${second.id}`, { action: 'explode' }, cookieValue()), deps, second.id);
  assert.equal(unknown.headers.get('location'), '/world?e=invalid');
});

test('a failed task retries into a new task that runs and points back', async () => {
  const { repository, employee } = await fixture();
  const first = await repository.createTask({ employeeId: employee.id, title: 'Plan', brief: 'Ship it.', input: { week: 1 } });
  await repository.claimTask(first.id);
  await repository.failTask(first.id, 'provider said no');
  const deps = { repository, auth, now: () => now, fetch: (async () => geminiOk('second answer')) as typeof fetch, env: { GEMINI_API_KEY: 'test-key' } };
  const response = await handleTaskAction(form(`/api/world/tasks/${first.id}`, { action: 'retry' }, cookieValue()), deps, first.id);
  assert.equal(response.status, 303);
  const location = response.headers.get('location') ?? '';
  const id = new URL(`http://world.test${location}`).searchParams.get('task');
  assert.ok(id && id !== first.id);
  const retry = await repository.getTask(id);
  assert.equal(retry?.status, 'succeeded');
  assert.equal(retry?.retryOf, first.id);
  assert.equal(retry?.output, 'second answer');
  assert.deepEqual(retry?.input, { week: 1 });
  assert.equal((await repository.getTask(first.id))?.status, 'failed', 'the original keeps its result');
  assert.equal((await repository.listTasks()).length, 2);
});

test('only a failed or cancelled task is retried, and only if it exists', async () => {
  const { repository, employee } = await fixture();
  const done = await repository.createTask({ employeeId: employee.id, title: 't', brief: 'b' });
  await repository.claimTask(done.id);
  await repository.completeTask(done.id, { output: 'x', tokensIn: 1, tokensOut: 1, costUsd: 0 });
  const deps = { repository, auth, now: () => now, fetch: (async () => geminiOk()) as typeof fetch };
  const refused = await handleTaskAction(form(`/api/world/tasks/${done.id}`, { action: 'retry' }, cookieValue()), deps, done.id);
  assert.equal(refused.headers.get('location'), `/world?task=${done.id}&e=notretryable`);

  const missing = '00000000-0000-0000-0000-000000000000';
  const absent = await handleTaskAction(form(`/api/world/tasks/${missing}`, { action: 'retry' }, cookieValue()), deps, missing);
  assert.equal(absent.headers.get('location'), '/world?e=notfound');
});

test('maintenance closes an abandoned run, and task creation does the same', async () => {
  const { repository, employee } = await fixture();
  const future = new Date(Date.now() + STALE_TASK_MS + 60_000);
  const session = createSession({ secret: SECRET, now: future }).value;
  const deps = { repository, auth, now: () => future };

  const abandoned = await repository.createTask({ employeeId: employee.id, title: 'a', brief: 'b' });
  await repository.claimTask(abandoned.id);

  const anon = await handleRecover(form('/api/world/maintenance/recover', {}), deps);
  assert.equal(anon.headers.get('location'), '/world/login?e=session');

  const response = await handleRecover(form('/api/world/maintenance/recover', {}, session), deps);
  assert.equal(response.headers.get('location'), '/world?e=recovered');
  assert.equal((await repository.getTask(abandoned.id))?.status, 'failed');
  assert.equal((await repository.getTask(abandoned.id))?.error, STALE_TASK_REASON);

  const abandonedToo = await repository.createTask({ employeeId: employee.id, title: 'a2', brief: 'b' });
  await repository.claimTask(abandonedToo.id);
  const created = await handleCreateTask(form('/api/world/tasks', { title: 'new', brief: 'work' }, session), {
    ...deps,
    fetch: (async () => geminiOk('ok')) as typeof fetch,
    env: { GEMINI_API_KEY: 'test-key' },
  });
  assert.equal(created.status, 303);
  assert.equal((await repository.getTask(abandonedToo.id))?.status, 'failed', 'creation heals the abandoned run first');
});
