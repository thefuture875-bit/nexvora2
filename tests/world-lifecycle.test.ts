import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_MAX_OUTPUT_TOKENS,
  DEFAULT_TEMPERATURE,
  STALE_TASK_MS,
  assertTransition,
  canTransition,
  employeeProblems,
  isClaimable,
  isRetryable,
  isTerminal,
  normalizeEmployee,
  normalizeSlug,
  remainingBudgetUsd,
  usd,
  withinBudget,
} from '../lib/world/lifecycle.ts';
import { SEED_EMPLOYEES } from '../lib/world/seed.ts';
import { TASK_STATUSES, type TaskStatus } from '../lib/world/types.ts';

test('only queued -> running -> finished, with cancellation, is legal', () => {
  const legal: [TaskStatus, TaskStatus][] = [
    ['queued', 'running'],
    ['queued', 'cancelled'],
    ['running', 'succeeded'],
    ['running', 'failed'],
    ['running', 'cancelled'],
  ];
  for (const from of TASK_STATUSES) {
    for (const to of TASK_STATUSES) {
      assert.equal(canTransition(from, to), legal.some(([a, b]) => a === from && b === to), `${from} -> ${to}`);
    }
  }
  assert.throws(() => assertTransition('queued', 'succeeded'), /cannot move from "queued" to "succeeded"/);
  assert.throws(() => assertTransition('succeeded', 'running'), /cannot move/);
  assert.equal(isTerminal('succeeded'), true);
  assert.equal(isTerminal('failed'), true);
  assert.equal(isTerminal('cancelled'), true);
  assert.equal(isTerminal('running'), false);
  assert.equal(isClaimable({ status: 'queued' }), true);
  assert.equal(isClaimable({ status: 'running' }), false);
  assert.equal(isClaimable({ status: 'cancelled' }), false);
});

test('a retry is allowed only from a finished run that did not succeed', () => {
  assert.equal(isRetryable('failed'), true);
  assert.equal(isRetryable('cancelled'), true);
  for (const status of ['queued', 'running', 'succeeded'] as TaskStatus[]) assert.equal(isRetryable(status), false, status);
  assert.equal(STALE_TASK_MS, 10 * 60_000);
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

test('the roster is eight valid employees, one per specialism', () => {
  assert.deepEqual(
    SEED_EMPLOYEES.map((employee) => employee.slug),
    ['ceo', 'cto', 'cmo', 'cfo', 'coo', 'cdo', 'cro', 'clo'],
  );
  for (const employee of SEED_EMPLOYEES) {
    assert.deepEqual(employeeProblems(employee), [], employee.slug);
    assert.equal(employee.provider, 'gemini');
    assert.equal(employee.model, 'gemini-flash-latest');
    assert.deepEqual(employee.fallbackChain, [{ provider: 'gemini', model: 'gemini-3.5-flash-lite' }]);
    assert.equal(employee.monthlyBudgetUsd, 2);
    assert.match(employee.nameAr, /[\u0600-\u06FF]/, employee.slug);
    assert.ok(employee.systemPrompt.length > 500, employee.slug);
  }
  const monthly = SEED_EMPLOYEES.reduce((total, employee) => total + (employee.monthlyBudgetUsd ?? 0), 0);
  assert.equal(monthly, 16, 'the company is capped at sixteen dollars a month');
});

test('employeeProblems names every fault at once', () => {
  const problems = employeeProblems({
    slug: '   ',
    name: '',
    nameAr: '',
    role: 'x'.repeat(200),
    department: '',
    language: 'fr' as never,
    systemPrompt: 'ok',
    provider: 'other' as never,
    model: '',
    temperature: 3,
    maxOutputTokens: 0,
    monthlyBudgetUsd: -1,
    fallbackChain: [{ provider: 'nope' as never, model: '' }],
  });
  for (const fragment of ['slug is required', 'name is required', 'nameAr is required', 'role must be at most', 'department is required', 'language must be one of', 'provider must be one of', 'model is required', 'temperature', 'maxOutputTokens', 'monthlyBudgetUsd', 'fallbackChain[0]']) {
    assert.ok(problems.some((problem) => problem.includes(fragment)), `missing: ${fragment}`);
  }
});

test('normalizeEmployee fills the defaults and trims', () => {
  const data = normalizeEmployee({
    slug: ' Ops Lead ',
    name: ' Ops ',
    nameAr: ' عمليات ',
    role: 'Ops',
    department: ' Operations ',
    language: 'ar',
    systemPrompt: ' be useful ',
    provider: 'openai',
    model: ' gpt-x ',
  });
  assert.equal(data.slug, 'ops-lead');
  assert.equal(data.name, 'Ops');
  assert.equal(data.nameAr, 'عمليات');
  assert.equal(data.department, 'Operations');
  assert.equal(data.language, 'ar');
  assert.equal(data.systemPrompt, 'be useful');
  assert.equal(data.model, 'gpt-x');
  assert.equal(data.temperature, DEFAULT_TEMPERATURE);
  assert.equal(data.maxOutputTokens, DEFAULT_MAX_OUTPUT_TOKENS);
  assert.equal(data.monthlyBudgetUsd, 0);
  assert.equal(data.status, 'active');
  assert.deepEqual(data.fallbackChain, []);
});
