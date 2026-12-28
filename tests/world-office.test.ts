import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MemoryWorldRepository } from '../lib/world/repository-memory.ts';
import { SEED_EMPLOYEES } from '../lib/world/seed.ts';
import type { WorldRepository } from '../lib/world/repository.ts';
import type { Task } from '../lib/world/types.ts';
import {
  DONE_WINDOW_MS,
  STALE_RUNNING_MS,
  activeTaskOf,
  buildOfficeView,
  loadOfficeState,
  stateForTask,
} from '../lib/world/office.ts';

const NOW = new Date('2026-12-27T18:00:00.000Z');

/** A task shaped like the repository's, with only the fields the office reads. */
function task(overrides: Partial<Task> = {}): Task {
  return {
    id: 'task-1',
    employeeId: 'employee-1',
    title: 'Draft the pricing page',
    brief: 'Write it.',
    status: 'queued',
    input: {},
    output: null,
    error: null,
    tokensIn: 0,
    tokensOut: 0,
    costUsd: 0,
    createdAt: NOW.toISOString(),
    updatedAt: NOW.toISOString(),
    startedAt: null,
    finishedAt: null,
    retryOf: null,
    cancelledAt: null,
    runId: null,
    kind: 'work',
    acceptance: null,
    reviewedBy: null,
    verdict: null,
    reviewNotes: null,
    round: 1,
    ...overrides,
  };
}

test('nothing to do is idle, and a queued task is thinking', () => {
  assert.equal(stateForTask(null, 0, NOW), 'idle');
  assert.equal(stateForTask(task({ status: 'queued' }), 0, NOW), 'thinking');
});

test('a running task is thinking until an answer comes back, then working', () => {
  const running = task({ status: 'running', startedAt: NOW.toISOString() });
  assert.equal(stateForTask(running, 0, NOW), 'thinking');
  assert.equal(stateForTask(running, 1, NOW), 'working');
  assert.equal(stateForTask(running, 3, NOW), 'working');
});

test('a run that just finished is done, and one older than the window is idle again', () => {
  const finished = task({ status: 'succeeded', output: 'done', finishedAt: NOW.toISOString() });
  assert.equal(stateForTask(finished, 0, NOW), 'done');
  const later = new Date(NOW.getTime() + DONE_WINDOW_MS + 1);
  assert.equal(stateForTask(finished, 0, later), 'idle');
});

test('a failed run reads as stopped, never as done', () => {
  const failed = task({ status: 'failed', error: 'timed out', finishedAt: NOW.toISOString() });
  assert.equal(stateForTask(failed, 0, NOW), 'failed');
  const later = new Date(NOW.getTime() + DONE_WINDOW_MS + 1);
  assert.equal(stateForTask(failed, 0, later), 'idle');
});

test('a running task nobody has touched for ten minutes is not shown as work', () => {
  const abandoned = task({ status: 'running', startedAt: NOW.toISOString() });
  const later = new Date(NOW.getTime() + STALE_RUNNING_MS + 1);
  assert.equal(stateForTask(abandoned, 0, later), 'idle');
  // one second inside the window it is still work in progress
  const inside = new Date(NOW.getTime() + STALE_RUNNING_MS - 1000);
  assert.equal(stateForTask(abandoned, 0, inside), 'thinking');
});

test('work in flight wins over the newest finished task', () => {
  const older = task({ id: 'a', status: 'succeeded', finishedAt: NOW.toISOString() });
  const running = task({ id: 'b', status: 'running', createdAt: '2026-12-27T17:00:00.000Z' });
  // newest first, as both repositories return them
  assert.equal(activeTaskOf([older, running])?.id, 'b');
  assert.equal(activeTaskOf([]), null);
});

async function fixture() {
  const repository = new MemoryWorldRepository(SEED_EMPLOYEES);
  const ceo = await repository.getEmployeeBySlug('ceo');
  const cto = await repository.getEmployeeBySlug('cto');
  const cmo = await repository.getEmployeeBySlug('cmo');
  const cfo = await repository.getEmployeeBySlug('cfo');
  assert.ok(ceo && cto && cmo && cfo);
  return { repository, ceo, cto, cmo, cfo };
}

test('the office reads one state per employee from the rows', async () => {
  const { repository, ceo, cto } = await fixture();

  const queued = await repository.createTask({ employeeId: ceo.id, title: 'Plan the quarter', brief: 'Plan it.' });
  await repository.createTask({ employeeId: cto.id, title: 'Review the schema', brief: 'Review it.' });
  const claimed = await repository.claimTask(queued.id);
  assert.ok(claimed);

  const view = await buildOfficeView(repository, { now: new Date() });
  assert.equal(view.employees.length, SEED_EMPLOYEES.length);

  const bySlug = new Map(view.employees.map((employee) => [employee.slug, employee]));
  assert.equal(bySlug.get('ceo')?.state, 'thinking');
  assert.equal(bySlug.get('ceo')?.task?.title, 'Plan the quarter');
  assert.equal(bySlug.get('cto')?.state, 'thinking');
  assert.equal(bySlug.get('cmo')?.state, 'idle');
  assert.equal(bySlug.get('cmo')?.task, null);
});

test('a model call behind a running task turns it to working', async () => {
  const { repository, cto } = await fixture();
  const created = await repository.createTask({ employeeId: cto.id, title: 'Write the migration', brief: 'Write it.' });
  await repository.claimTask(created.id);
  await repository.recordLlmCall({
    taskId: created.id,
    employeeId: cto.id,
    provider: 'gemini',
    model: 'gemini-flash-latest',
    attempt: 1,
    tokensIn: 900,
    cachedTokens: 0,
    tokensOut: 200,
    costUsd: 0.0009,
    latencyMs: 2100,
    status: 'ok',
    error: null,
  });

  const view = await buildOfficeView(repository, { now: new Date() });
  const entry = view.employees.find((employee) => employee.slug === 'cto');
  assert.equal(entry?.state, 'working');
});

test('a finished run is done, and the panel sees the same task and the money it cost', async () => {
  const { repository, cfo } = await fixture();
  const created = await repository.createTask({ employeeId: cfo.id, title: 'Model the year', brief: 'Model it.' });
  await repository.claimTask(created.id);
  await repository.recordLlmCall({
    taskId: created.id,
    employeeId: cfo.id,
    provider: 'gemini',
    model: 'gemini-flash-latest',
    attempt: 1,
    tokensIn: 1000,
    cachedTokens: 0,
    tokensOut: 400,
    costUsd: 0.0012,
    latencyMs: 2400,
    status: 'ok',
    error: null,
  });
  await repository.completeTask(created.id, { output: 'three scenarios', tokensIn: 1000, tokensOut: 400, costUsd: 0.0012 });

  const view = await buildOfficeView(repository, { now: new Date() });
  const entry = view.employees.find((employee) => employee.slug === 'cfo');
  assert.equal(entry?.state, 'done');
  assert.equal(entry?.task?.status, 'succeeded');
  assert.equal(entry?.recent.length, 1);
  assert.equal(entry?.recent[0].costUsd, 0.0012);
  assert.equal(entry?.spentMonthUsd, 0.0012);
});

test("the panel lists a person's own tasks, newest first and capped", async () => {
  const { repository, cmo, cto } = await fixture();
  for (let i = 0; i < 7; i += 1) {
    await repository.createTask({ employeeId: cmo.id, title: `Campaign ${i}`, brief: 'Do it.' });
    // a millisecond apart, so "newest first" is a fact and not a tie-break
    await new Promise((resolve) => setTimeout(resolve, 2));
  }
  await repository.createTask({ employeeId: cto.id, title: 'Not hers', brief: 'Do it.' });

  const view = await buildOfficeView(repository, { now: new Date() });
  const entry = view.employees.find((employee) => employee.slug === 'cmo');
  assert.equal(entry?.recent.length, 5);
  assert.ok(entry?.recent.every((item) => item.title.startsWith('Campaign')));
  assert.equal(entry?.recent[0].title, 'Campaign 6');
});

test('a database that throws becomes a state the page draws, not an exception', async () => {
  const broken: WorldRepository = {
    listEmployees: async () => {
      const error = new Error('connect ECONNREFUSED 10.0.0.1:5432') as Error & { code: string };
      error.code = 'ECONNREFUSED';
      throw error;
    },
  } as unknown as WorldRepository;

  const state = await loadOfficeState({
    repository: () => broken,
    env: { WORLD_DATABASE_URL: 'postgres://user:secret@db.example.com:5432/nexvora' },
    log: () => {},
  });
  assert.equal(state.status, 'failed');
  if (state.status === 'failed') {
    assert.equal(state.failure.kind, 'unreachable');
    assert.equal(state.failure.code, 'ECONNREFUSED');
    assert.equal(state.failure.target, 'db.example.com/nexvora');
  }
});

test('no connection string is its own state, not a failure', async () => {
  const state = await loadOfficeState({ repository: () => null, log: () => {} });
  assert.equal(state.status, 'no_database');
});

test('a cancelled task sits in the failed pose for the done window, then idles', () => {
  const cancelled = task({ status: 'cancelled', finishedAt: NOW.toISOString(), cancelledAt: NOW.toISOString() });
  assert.equal(stateForTask(cancelled, 0, NOW), 'failed');
  assert.equal(stateForTask(cancelled, 0, new Date(NOW.getTime() + DONE_WINDOW_MS + 1_000)), 'idle');
});
