import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AllProvidersFailedError, BudgetExhaustedError, UnknownModelError } from '../lib/world/ai/errors.ts';
import { ProviderError } from '../lib/world/ai/types.ts';
import { callModel, modelChain } from '../lib/world/ai/gateway.ts';
import { MemoryWorldRepository } from '../lib/world/repository-memory.ts';
import { SEED_EMPLOYEES } from '../lib/world/seed.ts';
import type { Employee, Task } from '../lib/world/types.ts';

const ENV = { GEMINI_API_KEY: 'test-key' };

const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const geminiOk = (text = 'plan', usage = { promptTokenCount: 1000, cachedContentTokenCount: 0, candidatesTokenCount: 500 }) =>
  reply({ candidates: [{ content: { parts: [{ text }] } }], usageMetadata: usage });

type Call = { url: string; init: RequestInit };

/** A fetch that answers from a script, one entry per attempt, and records what it was asked. */
function scriptedFetch(script: (() => Promise<Response>)[]) {
  const calls: Call[] = [];
  const fetchImpl = (async (url: string, init: RequestInit = {}) => {
    calls.push({ url: String(url), init });
    const next = script.shift();
    if (!next) throw new Error('unexpected fetch call');
    return next();
  }) as typeof fetch;
  return { fetch: fetchImpl, calls };
}

async function fixture(overrides: Partial<Employee> = {}) {
  const repository = new MemoryWorldRepository(SEED_EMPLOYEES);
  const seeded = await repository.getEmployeeBySlug('ceo');
  assert.ok(seeded);
  const employee: Employee = { ...seeded, ...overrides };
  const task: Task = await repository.createTask({ employeeId: seeded.id, title: 'Plan the week', brief: 'Ship Phase 0.' });
  return { repository, employee, task };
}

const run = (repository: MemoryWorldRepository, employee: Employee, task: Task, fetchImpl: typeof fetch, extra: Record<string, unknown> = {}) =>
  callModel(
    { employee, task, request: { system: 'be useful', messages: [{ role: 'user', text: task.brief }], temperature: 0.4, maxOutputTokens: 1000 } },
    { repository, fetch: fetchImpl, env: ENV, ...extra },
  );

test('the chain is the employee model then its fallbacks', () => {
  assert.deepEqual(modelChain(SEED_EMPLOYEES[0] as Employee), [
    { provider: 'gemini', model: 'gemini-flash-latest' },
    { provider: 'gemini', model: 'gemini-3.5-flash-lite' },
  ]);
});

test('a successful call returns the text, the usage and one recorded attempt', async () => {
  const { repository, employee, task } = await fixture();
  const { fetch, calls } = scriptedFetch([async () => geminiOk('the plan')]);
  const outcome = await run(repository, employee, task, fetch);

  assert.equal(outcome.text, 'the plan');
  assert.equal(outcome.provider, 'gemini');
  assert.deepEqual(outcome.usage, { tokensIn: 1000, cachedTokens: 0, tokensOut: 500 });
  assert.equal(outcome.attempts.length, 1);
  assert.equal(outcome.totalCostUsd, 0.002625);
  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /models\/gemini-flash-latest:generateContent$/);
  assert.equal((calls[0].init.headers as Record<string, string>)['x-goog-api-key'], 'test-key');
  const body = JSON.parse(String(calls[0].init.body));
  assert.deepEqual(body.systemInstruction, { parts: [{ text: 'be useful' }] });
  assert.deepEqual(body.contents, [{ role: 'user', parts: [{ text: 'Ship Phase 0.' }] }]);
  assert.equal(body.generationConfig.maxOutputTokens, 1000);
  assert.equal(body.generationConfig.temperature, 0.4);

  const recorded = await repository.listLlmCalls(task.id);
  assert.equal(recorded.length, 1);
  assert.equal(recorded[0].status, 'ok');
  assert.equal(recorded[0].attempt, 1);
  assert.equal(recorded[0].tokensIn, 1000);
  assert.equal(recorded[0].costUsd, 0.002625);
});

test('a 429 falls through to the fallback and both attempts are recorded', async () => {
  const { repository, employee, task } = await fixture();
  const { fetch, calls } = scriptedFetch([async () => reply({ error: 'rate limited' }, 429), async () => geminiOk('second try')]);
  const outcome = await run(repository, employee, task, fetch);

  assert.equal(outcome.text, 'second try');
  assert.equal(outcome.model, 'gemini-3.5-flash-lite');
  assert.deepEqual(outcome.attempts.map((attempt) => [attempt.attempt, attempt.status]), [[1, 'error'], [2, 'ok']]);
  assert.match(outcome.attempts[0].error ?? '', /429/);
  assert.equal(calls.length, 2);
  assert.match(calls[1].url, /models\/gemini-3\.5-flash-lite:generateContent$/);
  // 1000 in at $0.30/M plus 500 out at $2.50/M
  assert.equal(outcome.totalCostUsd, 0.00155);
  const recorded = await repository.listLlmCalls(task.id);
  assert.deepEqual(recorded.map((call) => call.status), ['error', 'ok']);
  assert.equal(recorded[0].costUsd, 0);
});

test('a 5xx falls through too', async () => {
  const { repository, employee, task } = await fixture();
  const { fetch } = scriptedFetch([async () => reply({ error: 'upstream' }, 503), async () => geminiOk('recovered')]);
  const outcome = await run(repository, employee, task, fetch);
  assert.equal(outcome.text, 'recovered');
  assert.equal(outcome.attempts.length, 2);
  assert.match(outcome.attempts[0].error ?? '', /503/);
});

test('a timeout is abandoned and the next model is tried', async () => {
  const { repository, employee, task } = await fixture();
  const slow = (async (_url: string, init: RequestInit = {}) =>
    new Promise<Response>((_resolve, reject) => {
      const signal = init.signal as AbortSignal;
      signal.addEventListener('abort', () => reject(signal.reason ?? new Error('aborted')), { once: true });
    })) as typeof fetch;
  let second = 0;
  const fetchImpl = (async (url: string, init: RequestInit = {}) => {
    if (second++ === 0) return slow(url, init);
    return geminiOk('after timeout');
  }) as typeof fetch;

  const outcome = await run(repository, employee, task, fetchImpl, { timeoutMs: 5 });
  assert.equal(outcome.text, 'after timeout');
  assert.deepEqual(outcome.attempts.map((attempt) => attempt.status), ['error', 'ok']);
  assert.match(outcome.attempts[0].error ?? '', /timed out after 5ms/);
  const recorded = await repository.listLlmCalls(task.id);
  assert.match(recorded[0].error ?? '', /timed out/);
});

test('a spent budget refuses before any call is made', async () => {
  const { repository, employee, task } = await fixture({ monthlyBudgetUsd: 5 });
  await repository.recordLlmCall({
    taskId: task.id,
    employeeId: employee.id,
    provider: 'gemini',
    model: 'gemini-flash-latest',
    attempt: 1,
    tokensIn: 0,
    cachedTokens: 0,
    tokensOut: 0,
    costUsd: 5,
    latencyMs: 10,
    status: 'ok',
    error: null,
  });
  const { fetch, calls } = scriptedFetch([async () => geminiOk()]);
  await assert.rejects(() => run(repository, employee, task, fetch), BudgetExhaustedError);
  await assert.rejects(() => run(repository, employee, task, fetch), /monthly budget exhausted/);
  assert.equal(calls.length, 0, 'no provider was called');
  assert.equal((await repository.listLlmCalls(task.id)).length, 1, 'only the pre-existing call is there');
});

test('a 400 stops the chain instead of spending it', async () => {
  const { repository, employee, task } = await fixture();
  const { fetch, calls } = scriptedFetch([async () => reply({ error: 'bad request' }, 400), async () => geminiOk()]);
  await assert.rejects(() => run(repository, employee, task, fetch), ProviderError);
  assert.equal(calls.length, 1);
  const recorded = await repository.listLlmCalls(task.id);
  assert.equal(recorded.length, 1);
  assert.equal(recorded[0].status, 'error');
});

test('a missing key is recorded as a skipped attempt and the chain moves on', async () => {
  const { repository, employee, task } = await fixture();
  const { fetch, calls } = scriptedFetch([]);
  await assert.rejects(() => run(repository, employee, task, fetch, { env: {} }), AllProvidersFailedError);
  assert.equal(calls.length, 0);
  const recorded = await repository.listLlmCalls(task.id);
  assert.deepEqual(recorded.map((call) => call.attempt), [1, 2]);
  assert.match(recorded[0].error ?? '', /GEMINI_API_KEY/);
});

test('every model failing surfaces as one error naming each attempt', async () => {
  const { repository, employee, task } = await fixture();
  const { fetch } = scriptedFetch([async () => reply({}, 500), async () => reply({}, 500)]);
  await assert.rejects(() => run(repository, employee, task, fetch), (error: unknown) => {
    assert.ok(error instanceof AllProvidersFailedError);
    assert.equal(error.attempts.length, 2);
    return true;
  });
  const recorded = await repository.listLlmCalls(task.id);
  assert.deepEqual(recorded.map((call) => call.status), ['error', 'error']);
});

test('an unpriced model is refused before a call or a record', async () => {
  const { repository, employee, task } = await fixture({ model: 'gemini-9-imaginary' });
  const { fetch, calls } = scriptedFetch([]);
  await assert.rejects(() => run(repository, employee, task, fetch), UnknownModelError);
  assert.equal(calls.length, 0);
  assert.equal((await repository.listLlmCalls(task.id)).length, 0);
});

test('a caller cancellation stops the chain instead of trying the fallback', async () => {
  const { repository, employee, task } = await fixture();
  const controller = new AbortController();
  const fetchImpl = (async (_url: string, init: RequestInit = {}) =>
    new Promise<Response>((_resolve, reject) => {
      const signal = init.signal as AbortSignal;
      signal.addEventListener('abort', () => reject(signal.reason ?? new Error('aborted')), { once: true });
      controller.abort();
    })) as typeof fetch;
  await assert.rejects(
    () =>
      callModel(
        { employee, task, request: { messages: [{ role: 'user', text: 'x' }], signal: controller.signal } },
        { repository, fetch: fetchImpl, env: ENV },
      ),
    /cancelled by the caller/,
  );
  const recorded = await repository.listLlmCalls(task.id);
  assert.equal(recorded.length, 1, 'the second model was not tried');
  assert.match(recorded[0].error ?? '', /cancelled/);
});
