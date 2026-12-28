import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MemoryWorldRepository } from '../lib/world/repository-memory.ts';
import { runTask } from '../lib/world/run-task.ts';
import { SEED_EMPLOYEES } from '../lib/world/seed.ts';

const ENV = { GEMINI_API_KEY: 'test-key' };
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const geminiOk = (text = 'the plan') => reply({ candidates: [{ content: { parts: [{ text }] } }], usageMetadata: { promptTokenCount: 1000, candidatesTokenCount: 500 } });

function scriptedFetch(script: (() => Promise<Response>)[]) {
  let calls = 0;
  const fetchImpl = (async () => {
    calls++;
    const next = script.shift();
    if (!next) throw new Error('unexpected fetch call');
    return next();
  }) as typeof fetch;
  return { fetch: fetchImpl, count: () => calls };
}

async function fixture(employeePatch: Record<string, unknown> = {}) {
  const repository = new MemoryWorldRepository([{ ...SEED_EMPLOYEES[0], ...employeePatch }]);
  const employee = await repository.getEmployeeBySlug('ceo');
  assert.ok(employee);
  const task = await repository.createTask({ employeeId: employee.id, title: 'Plan the week', brief: 'Ship Phase 0.' });
  return { repository, employee, task };
}

test('a task that is already claimed is not run twice', async () => {
  const { repository, task } = await fixture();
  await repository.claimTask(task.id);
  const { fetch, count } = scriptedFetch([]);
  const outcome = await runTask(task.id, { repository, fetch, env: ENV });
  assert.equal(outcome.ran, false);
  assert.equal(outcome.reason, 'claim_lost');
  assert.equal(outcome.task?.status, 'running');
  assert.equal(count(), 0);
  assert.equal((await repository.listLlmCalls(task.id)).length, 0);
});

test('an unknown task id runs nothing', async () => {
  const { repository } = await fixture();
  const { fetch, count } = scriptedFetch([]);
  const outcome = await runTask('00000000-0000-0000-0000-000000000000', { repository, fetch, env: ENV });
  assert.equal(outcome.ran, false);
  assert.equal(outcome.task, null);
  assert.equal(count(), 0);
});

test('a successful run writes the output, the tokens and the cost back', async () => {
  const { repository, task } = await fixture();
  const { fetch } = scriptedFetch([async () => geminiOk('ship the gateway')]);
  const outcome = await runTask(task.id, { repository, fetch, env: ENV });
  assert.equal(outcome.ran, true);
  assert.equal(outcome.task?.status, 'succeeded');
  assert.equal(outcome.task?.output, 'ship the gateway');
  assert.equal(outcome.task?.tokensIn, 1000);
  assert.equal(outcome.task?.tokensOut, 500);
  assert.equal(outcome.task?.costUsd, 0.002625);
  assert.equal(outcome.task?.error, null);
  assert.ok(outcome.task?.startedAt);
  assert.ok(outcome.task?.finishedAt);
  assert.equal((await repository.listLlmCalls(task.id)).length, 1);
});

test('a run that falls back still writes the delivered output and the total cost', async () => {
  const { repository, task } = await fixture();
  const { fetch } = scriptedFetch([async () => reply({ error: 'slow down' }, 429), async () => geminiOk('from the fallback')]);
  const outcome = await runTask(task.id, { repository, fetch, env: ENV });
  assert.equal(outcome.task?.status, 'succeeded');
  assert.equal(outcome.task?.output, 'from the fallback');
  assert.equal(outcome.task?.costUsd, 0.00155);
  const calls = await repository.listLlmCalls(task.id);
  assert.deepEqual(calls.map((call) => call.status), ['error', 'ok']);
});

test('a provider refusal fails the task instead of throwing', async () => {
  const { repository, task } = await fixture();
  const { fetch } = scriptedFetch([async () => reply({ error: 'bad request' }, 400)]);
  const outcome = await runTask(task.id, { repository, fetch, env: ENV });
  assert.equal(outcome.ran, true);
  assert.equal(outcome.task?.status, 'failed');
  assert.equal(outcome.task?.output, null);
  assert.match(outcome.task?.error ?? '', /gemini returned 400/);
  assert.ok(outcome.task?.finishedAt);
});

test('a spent budget fails the task before any call', async () => {
  const { repository, task } = await fixture({ monthlyBudgetUsd: 0 });
  const { fetch, count } = scriptedFetch([]);
  const outcome = await runTask(task.id, { repository, fetch, env: ENV });
  assert.equal(outcome.task?.status, 'failed');
  assert.match(outcome.task?.error ?? '', /monthly budget exhausted/);
  assert.equal(count(), 0);
});

test('a cancelled task is never claimed or sent to a model', async () => {
  const { repository, task } = await fixture();
  await repository.cancelTask(task.id);
  const { fetch, count } = scriptedFetch([]);
  const outcome = await runTask(task.id, { repository, fetch, env: ENV });
  assert.equal(outcome.ran, false);
  assert.equal(outcome.task?.status, 'cancelled');
  assert.equal(count(), 0);
});

test('a task cancelled while the model is answering is not resurrected', async () => {
  const { repository, task } = await fixture();
  const fetchImpl = (async () => {
    await repository.cancelTask(task.id, 'cancelled by owner');
    return geminiOk('too late');
  }) as typeof fetch;
  const outcome = await runTask(task.id, { repository, fetch: fetchImpl, env: ENV });
  assert.equal(outcome.ran, true);
  assert.equal(outcome.task?.status, 'cancelled');
  assert.equal(outcome.task?.output, null);
  assert.equal((await repository.listLlmCalls(task.id)).length, 1, 'the call that was in flight is still recorded');
});

test('a failure that arrives after a cancellation does not throw', async () => {
  const { repository, task } = await fixture();
  const fetchImpl = (async () => {
    await repository.cancelTask(task.id);
    throw new Error('network went away');
  }) as typeof fetch;
  const outcome = await runTask(task.id, { repository, fetch: fetchImpl, env: ENV });
  assert.equal(outcome.task?.status, 'cancelled');
});
