import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_MAX_OUTPUT_TOKENS,
  DEFAULT_TEMPERATURE,
  assertTransition,
  canTransition,
  employeeProblems,
  isClaimable,
  isTerminal,
  normalizeEmployee,
  normalizeSlug,
  remainingBudgetUsd,
  usd,
  withinBudget,
} from '../lib/world/lifecycle.ts';
import { SEED_EMPLOYEES } from '../lib/world/seed.ts';
import { TASK_STATUSES, type TaskStatus } from '../lib/world/types.ts';

test('only queued -> running -> finished is legal', () => {
  const legal: [TaskStatus, TaskStatus][] = [['queued', 'running'], ['running', 'succeeded'], ['running', 'failed']];
  for (const from of TASK_STATUSES) {
    for (const to of TASK_STATUSES) {
      assert.equal(canTransition(from, to), legal.some(([a, b]) => a === from && b === to), `${from} -> ${to}`);
    }
  }
  assert.throws(() => assertTransition('queued', 'succeeded'), /cannot move from "queued" to "succeeded"/);
  assert.throws(() => assertTransition('succeeded', 'running'), /cannot move/);
  assert.equal(isTerminal('succeeded'), true);
  assert.equal(isTerminal('failed'), true);
  assert.equal(isTerminal('running'), false);
  assert.equal(isClaimable({ status: 'queued' }), true);
  assert.equal(isClaimable({ status: 'running' }), false);
});

test('usd rounds to the six decimals the database stores and rejects nonsense', () => {
  assert.equal(usd(0.0012345678), 0.001235);
  assert.equal(usd(1), 1);
  assert.throws(() => usd(-1), /invalid USD amount/);
  assert.throws(() => usd(Number.NaN), /invalid USD amount/);
  assert.throws(() => usd(Number.POSITIVE_INFINITY), /invalid USD amount/);
});

test('budget helpers stop at zero and treat the ceiling as spent', () => {
  assert.equal(remainingBudgetUsd(5, 1.25), 3.75);
  assert.equal(remainingBudgetUsd(5, 9), 0);
  assert.equal(withinBudget(5, 4.999999), true);
  assert.equal(withinBudget(5, 5), false);
  assert.equal(withinBudget(0, 0), false);
});

test('slugs normalise to lowercase hyphenated words', () => {
  assert.equal(normalizeSlug('  Head of Design '), 'head-of-design');
  assert.equal(normalizeSlug('Ops__Lead!!'), 'ops-lead');
  assert.equal(normalizeSlug('--ceo--'), 'ceo');
  assert.equal(normalizeSlug('a'.repeat(60)).length, 40);
});

test('the seed CEO is a valid employee', () => {
  assert.equal(SEED_EMPLOYEES.length, 1);
  assert.deepEqual(employeeProblems(SEED_EMPLOYEES[0]), []);
  assert.equal(SEED_EMPLOYEES[0].slug, 'ceo');
  assert.equal(SEED_EMPLOYEES[0].provider, 'gemini');
  assert.equal(SEED_EMPLOYEES[0].model, 'gemini-flash-latest');
  assert.deepEqual(SEED_EMPLOYEES[0].fallbackChain, [{ provider: 'gemini', model: 'gemini-flash-lite-latest' }]);
  assert.ok(SEED_EMPLOYEES[0].systemPrompt.length > 100);
});

test('employeeProblems names every fault at once', () => {
  const problems = employeeProblems({
    slug: '   ',
    name: '',
    role: 'x'.repeat(200),
    systemPrompt: 'ok',
    provider: 'other' as never,
    model: '',
    temperature: 3,
    maxOutputTokens: 0,
    monthlyBudgetUsd: -1,
    fallbackChain: [{ provider: 'nope' as never, model: '' }],
  });
  for (const fragment of ['slug is required', 'name is required', 'role must be at most', 'provider must be one of', 'model is required', 'temperature', 'maxOutputTokens', 'monthlyBudgetUsd', 'fallbackChain[0]']) {
    assert.ok(problems.some((problem) => problem.includes(fragment)), `missing: ${fragment}`);
  }
});

test('normalizeEmployee fills the defaults and trims', () => {
  const data = normalizeEmployee({ slug: ' Ops Lead ', name: ' Ops ', role: 'Ops', systemPrompt: ' be useful ', provider: 'openai', model: ' gpt-x ' });
  assert.equal(data.slug, 'ops-lead');
  assert.equal(data.name, 'Ops');
  assert.equal(data.systemPrompt, 'be useful');
  assert.equal(data.model, 'gpt-x');
  assert.equal(data.temperature, DEFAULT_TEMPERATURE);
  assert.equal(data.maxOutputTokens, DEFAULT_MAX_OUTPUT_TOKENS);
  assert.equal(data.monthlyBudgetUsd, 0);
  assert.equal(data.status, 'active');
  assert.deepEqual(data.fallbackChain, []);
});
