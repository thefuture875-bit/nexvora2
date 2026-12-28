import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MemoryWorldRepository } from '../lib/world/repository-memory.ts';
import { SEED_EMPLOYEES } from '../lib/world/seed.ts';
import type { NewLlmCall } from '../lib/world/types.ts';

const repo = () => new MemoryWorldRepository(SEED_EMPLOYEES);
const ceo = async (r: MemoryWorldRepository = repo()) => {
  const employee = await r.getEmployeeBySlug('ceo');
  assert.ok(employee);
  return employee;
};
const call = (over: Partial<NewLlmCall> = {}): NewLlmCall => ({
  taskId: 'missing',
  employeeId: 'missing',
  provider: 'gemini',
  model: 'gemini-flash-latest',
  attempt: 1,
  tokensIn: 1000,
  cachedTokens: 0,
  tokensOut: 500,
  costUsd: 0.007,
  latencyMs: 900,
  status: 'ok',
  error: null,
  ...over,
});

test('the seed employee is there and lookups are normalised', async () => {
  const r = repo();
  const employees = await r.listEmployees();
  assert.equal(employees.length, SEED_EMPLOYEES.length);
  assert.equal(employees[0].slug, 'ceo');
  assert.deepEqual(await r.getEmployeeBySlug('  CEO '), employees[0]);
  assert.equal((await r.getEmployee(employees[0].id))?.slug, 'ceo');
  assert.equal(await r.getEmployee('00000000-0000-0000-0000-000000000000'), null);
  assert.equal(await r.getEmployeeBySlug('nobody'), null);
});

test('employees validate and slugs stay unique', async () => {
  const r = repo();
  await assert.rejects(() => r.createEmployee({ ...SEED_EMPLOYEES[0] }), /already exists/);
  await assert.rejects(() => r.createEmployee({ ...SEED_EMPLOYEES[0], slug: 'x', name: '' }), /name is required/);
  const created = await r.createEmployee({ ...SEED_EMPLOYEES[0], slug: ' Head of Design ', role: 'Design' });
  assert.equal(created.slug, 'head-of-design');
  assert.equal((await r.listEmployees()).length, SEED_EMPLOYEES.length + 1);
});

test('a task needs a real employee', async () => {
  const r = repo();
  await assert.rejects(() => r.createTask({ employeeId: 'nope', title: 't', brief: 'b' }), /employee not found/);
  const employee = await ceo(r);
  await assert.rejects(() => r.createTask({ employeeId: employee.id, title: '  ', brief: 'b' }), /title is required/);
  const task = await r.createTask({ employeeId: employee.id, title: 'Plan the week', brief: 'Ship Phase 0.', input: { week: 1 } });
  assert.equal(task.status, 'queued');
  assert.deepEqual(task.input, { week: 1 });
  assert.equal(task.startedAt, null);
});

test('a queued task is claimed exactly once', async () => {
  const r = repo();
  const employee = await ceo(r);
  const task = await r.createTask({ employeeId: employee.id, title: 't', brief: 'b' });
  const claimed = await r.claimTask(task.id);
  assert.equal(claimed?.status, 'running');
  assert.ok(claimed?.startedAt);
  assert.equal(await r.claimTask(task.id), null);
  assert.equal(await r.claimTask('missing'), null);
});

test('finishing a task records the result and refuses an illegal move', async () => {
  const r = repo();
  const employee = await ceo(r);
  const task = await r.createTask({ employeeId: employee.id, title: 't', brief: 'b' });
  await assert.rejects(() => r.completeTask(task.id, { output: 'x', tokensIn: 1, tokensOut: 1, costUsd: 0 }), /cannot move from "queued"/);
  await r.claimTask(task.id);
  const done = await r.completeTask(task.id, { output: 'result', tokensIn: 1200, tokensOut: 340, costUsd: 0.0012345 });
  assert.equal(done.status, 'succeeded');
  assert.equal(done.output, 'result');
  assert.equal(done.tokensIn, 1200);
  assert.equal(done.costUsd, 0.001235);
  assert.ok(done.finishedAt);
  await assert.rejects(() => r.completeTask(task.id, { output: 'again', tokensIn: 0, tokensOut: 0, costUsd: 0 }), /cannot move from "succeeded"/);
  await assert.rejects(() => r.failTask(task.id, 'late'), /cannot move from "succeeded"/);
  await assert.rejects(() => r.completeTask('missing', { output: 'x', tokensIn: 0, tokensOut: 0, costUsd: 0 }), /task not found/);
});

test('failing a running task keeps the reason', async () => {
  const r = repo();
  const employee = await ceo(r);
  const task = await r.createTask({ employeeId: employee.id, title: 't', brief: 'b' });
  await r.claimTask(task.id);
  const failed = await r.failTask(task.id, '  provider timeout  ');
  assert.equal(failed.status, 'failed');
  assert.equal(failed.error, 'provider timeout');
  assert.equal(failed.output, null);
});

test('llm calls are recorded against a task and summed per employee', async () => {
  const r = repo();
  const employee = await ceo(r);
  const task = await r.createTask({ employeeId: employee.id, title: 't', brief: 'b' });
  await assert.rejects(() => r.recordLlmCall(call()), /task not found/);
  await assert.rejects(() => r.recordLlmCall(call({ taskId: task.id })), /employee not found/);
  await assert.rejects(() => r.recordLlmCall(call({ taskId: task.id, employeeId: employee.id, attempt: 0 })), /attempt must be 1 or more/);
  const first = await r.recordLlmCall(call({ taskId: task.id, employeeId: employee.id, costUsd: 0.001, createdAt: '2026-12-01T00:00:00.000Z' }));
  await r.recordLlmCall(call({ taskId: task.id, employeeId: employee.id, attempt: 2, costUsd: 0.002, status: 'error', error: '429', createdAt: '2026-12-02T00:00:00.000Z' }));
  assert.ok(first.id);
  const calls = await r.listLlmCalls(task.id);
  assert.deepEqual(calls.map((entry) => entry.attempt), [1, 2]);
  assert.equal(await r.spendSince(employee.id, new Date('2026-11-01T00:00:00.000Z')), 0.003);
  assert.equal(await r.spendSince(employee.id, new Date('2026-12-02T00:00:00.000Z')), 0.002);
  assert.equal(await r.spendSince('someone-else', new Date('2026-11-01T00:00:00.000Z')), 0);
});

test('listTasks filters by employee and status and honours the limit', async () => {
  const r = repo();
  const employee = await ceo(r);
  const other = await r.createEmployee({ ...SEED_EMPLOYEES[0], slug: 'designer', role: 'Design' });
  const a = await r.createTask({ employeeId: employee.id, title: 'a', brief: 'b' });
  await r.createTask({ employeeId: employee.id, title: 'b', brief: 'b' });
  await r.createTask({ employeeId: other.id, title: 'c', brief: 'b' });
  assert.equal((await r.listTasks()).length, 3);
  assert.equal((await r.listTasks({ employeeId: employee.id })).length, 2);
  assert.equal((await r.listTasks({ employeeId: other.id })).length, 1);
  assert.equal((await r.listTasks({ status: 'queued' })).length, 3);
  await r.claimTask(a.id);
  assert.equal((await r.listTasks({ status: 'running' })).length, 1);
  assert.equal((await r.listTasks({ status: 'running', limit: 0 })).length, 1);
});

test('records handed out are copies', async () => {
  const r = repo();
  const employee = await ceo(r);
  employee.name = 'mutated';
  assert.equal((await r.getEmployeeBySlug('ceo'))?.name, SEED_EMPLOYEES[0].name);
  const task = await r.createTask({ employeeId: employee.id, title: 't', brief: 'b' });
  task.status = 'succeeded';
  assert.equal((await r.getTask(task.id))?.status, 'queued');
});

test('cancelling is terminal, keeps the reason, and cannot be undone by a claim', async () => {
  const r = repo();
  const employee = await ceo(r);
  const queued = await r.createTask({ employeeId: employee.id, title: 'q', brief: 'b' });
  const cancelled = await r.cancelTask(queued.id, 'cancelled by owner');
  assert.equal(cancelled.status, 'cancelled');
  assert.equal(cancelled.error, 'cancelled by owner');
  assert.ok(cancelled.cancelledAt);
  assert.ok(cancelled.finishedAt);
  assert.equal(await r.claimTask(queued.id), null);
  await assert.rejects(() => r.cancelTask(queued.id), /cannot move from "cancelled" to "cancelled"/);
  await assert.rejects(
    () => r.completeTask(queued.id, { output: 'x', tokensIn: 1, tokensOut: 1, costUsd: 0 }),
    /cannot move from "cancelled" to "succeeded"/,
  );
  await assert.rejects(() => r.cancelTask('missing'), /task not found/);
});

test('a running task can be cancelled', async () => {
  const r = repo();
  const employee = await ceo(r);
  const task = await r.createTask({ employeeId: employee.id, title: 't', brief: 'b' });
  await r.claimTask(task.id);
  const cancelled = await r.cancelTask(task.id);
  assert.equal(cancelled.status, 'cancelled');
  assert.equal(cancelled.error, 'cancelled by owner');
});

test('a retry is a new task that points at the run it repeats', async () => {
  const r = repo();
  const employee = await ceo(r);
  const first = await r.createTask({ employeeId: employee.id, title: 't', brief: 'b', input: { audience: 'owner' } });
  await r.claimTask(first.id);
  await r.failTask(first.id, 'provider said no');
  const retry = await r.createTask({ employeeId: employee.id, title: 't', brief: 'b', input: { audience: 'owner' }, retryOf: first.id });
  assert.notEqual(retry.id, first.id);
  assert.equal(retry.retryOf, first.id);
  assert.equal(retry.status, 'queued');
  assert.deepEqual(retry.input, { audience: 'owner' });
  assert.equal((await r.getTask(first.id))?.status, 'failed', 'the original keeps its result');
  await assert.rejects(
    () => r.createTask({ employeeId: employee.id, title: 't', brief: 'b', retryOf: 'missing' }),
    /task to retry not found/,
  );
});

test('recovery fails stale running tasks only, and running it twice changes nothing', async () => {
  const r = repo();
  const employee = await ceo(r);
  const abandoned = await r.createTask({ employeeId: employee.id, title: 'a', brief: 'b' });
  await r.claimTask(abandoned.id);
  const recovered = await r.recoverStaleRunning(new Date(Date.now() + 60_000), 'abandoned: no progress');
  assert.deepEqual(recovered.map((task) => task.id), [abandoned.id]);
  assert.equal((await r.getTask(abandoned.id))?.status, 'failed');
  assert.equal((await r.getTask(abandoned.id))?.error, 'abandoned: no progress');
  assert.deepEqual(await r.recoverStaleRunning(new Date(Date.now() + 60_000), 'abandoned: no progress'), []);

  const fresh = await r.createTask({ employeeId: employee.id, title: 'f', brief: 'b' });
  await r.claimTask(fresh.id);
  assert.deepEqual(await r.recoverStaleRunning(new Date(Date.now() - 60_000), 'abandoned'), []);
  assert.equal((await r.getTask(fresh.id))?.status, 'running');
});
