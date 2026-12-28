import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readMigrations } from '../lib/world/migrate.ts';
import { SEED_EMPLOYEES, seedEmployees, seedProblems } from '../lib/world/seed.ts';
import { TASK_STATUSES } from '../lib/world/types.ts';

const sql = readMigrations(new URL('../lib/world/migrations/', import.meta.url).pathname)
  .map((migration) => migration.sql)
  .join('\n');

test('the migration declares the three tables and their key columns', () => {
  for (const table of ['world_employees', 'world_tasks', 'world_llm_calls']) {
    assert.match(sql, new RegExp(`create table if not exists ${table}`), table);
  }
  for (const column of ['slug', 'name_ar', 'department', 'language', 'system_prompt', 'fallback_chain', 'monthly_budget_usd', 'max_output_tokens']) {
    assert.match(sql, new RegExp(`\\b${column}\\b`), `employees.${column}`);
  }
  for (const column of ['employee_id', 'brief', 'tokens_in', 'tokens_out', 'cost_usd', 'finished_at']) {
    assert.match(sql, new RegExp(`\\b${column}\\b`), `tasks.${column}`);
  }
  for (const column of ['task_id', 'cached_tokens', 'latency_ms', 'attempt']) {
    assert.match(sql, new RegExp(`\\b${column}\\b`), `llm_calls.${column}`);
  }
});

test('the database enforces the same rules the code does', () => {
  for (const status of TASK_STATUSES) assert.match(sql, new RegExp(`'${status}'`), status);
  assert.match(sql, /slug text not null unique/);
  assert.match(sql, /provider in \('openai', 'anthropic', 'gemini'\)/);
  assert.match(sql, /status in \('ok', 'error'\)/);
  assert.match(sql, /references world_employees \(id\)/);
  assert.match(sql, /references world_tasks \(id\) on delete cascade/);
  assert.match(sql, /jsonb_typeof\(fallback_chain\) = 'array'/);
  assert.match(sql, /world_tasks_outcome/);
  assert.match(sql, /world_employees_language_check/);
  assert.match(sql, /check \(language in \('ar', 'en'\)\)/);
  assert.match(sql, /create index if not exists world_tasks_queue_idx/);
  assert.match(sql, /create index if not exists world_llm_calls_employee_time_idx/);
});

test('the seed is valid data and stays valid', () => {
  assert.deepEqual(seedProblems(SEED_EMPLOYEES), []);
  assert.deepEqual(seedProblems([{ ...SEED_EMPLOYEES[0], slug: 'x', name: '' }]), ['x: name is required']);
  assert.deepEqual(seedProblems([{ ...SEED_EMPLOYEES[0], slug: 'ceo' }, { ...SEED_EMPLOYEES[0], slug: 'ceo' }]), ['ceo: duplicate slug']);
});

test('seeding inserts every employee once and never overwrites one', async () => {
  const statements: { sql: string; values?: unknown[] }[] = [];
  let existing = false;
  const db = {
    async query(query: string, values?: unknown[]) {
      statements.push({ sql: query, values });
      return { rows: existing ? [] : [{ id: 'employee-1' }] };
    },
  };
  const first = await seedEmployees(db, SEED_EMPLOYEES);
  assert.equal(first.length, 8);
  assert.ok(first.every((outcome) => outcome.created && !outcome.replaced));
  assert.equal(statements.length, 8);
  assert.match(statements[0].sql, /on conflict \(slug\) do nothing/);
  assert.deepEqual(statements[0].values?.slice(0, 6), ['ceo', 'Youssef', 'يوسف', 'Chief Executive Officer', 'Executive', 'ar']);
  assert.equal(statements[0].values?.[11], JSON.stringify(SEED_EMPLOYEES[0].fallbackChain));
  assert.equal(statements[0].values?.[12], 2);

  existing = true;
  statements.length = 0;
  const second = await seedEmployees(db, SEED_EMPLOYEES);
  assert.equal(second.length, 8);
  assert.ok(second.every((outcome) => !outcome.created && !outcome.replaced));
  // One insert and one refresh statement per existing row: the rewritten prompts
  // reach a live company without touching a name, a model or a budget.
  assert.equal(statements.filter((entry) => /^insert into/i.test(entry.sql)).length, 8);
  const refreshes = statements.filter((entry) => /system_prompt = \$2, temperature/.test(entry.sql));
  assert.equal(refreshes.length, 8);
  assert.doesNotMatch(refreshes[0].sql, /monthly_budget_usd = /);
  assert.doesNotMatch(refreshes[0].sql, /\bmodel = /);
});

test('a row still carrying the placeholder name is replaced from the roster', async () => {
  const statements: { sql: string; values?: unknown[] }[] = [];
  const db = {
    async query(query: string, values?: unknown[]) {
      statements.push({ sql: query, values });
      return { rows: /^\s*update/i.test(query) ? [{ id: 'employee-1' }] : [] };
    },
  };
  assert.deepEqual(await seedEmployees(db, [SEED_EMPLOYEES[0]]), [{ slug: 'ceo', created: false, replaced: true, refreshed: false }]);
  assert.match(statements[1].sql, /where slug = \$1 and name = \$14/);
  assert.equal(statements[1].values?.[13], 'NEXVORA CEO');
  assert.equal(statements[1].values?.[1], 'Youssef');
});

test('task control adds cancellation and retry without rewriting history', () => {
  const control = readMigrations(new URL('../lib/world/migrations/', import.meta.url).pathname).find(
    (migration) => migration.version === '0004',
  );
  assert.ok(control);
  assert.match(control.sql, /add column if not exists retry_of uuid/);
  assert.match(control.sql, /add column if not exists cancelled_at timestamptz/);
  assert.match(control.sql, /drop constraint if exists world_tasks_status_check/);
  assert.match(control.sql, /'cancelled'/);
  assert.match(control.sql, /world_tasks_stale_idx/);
  assert.match(control.sql, /world_tasks_retry_idx/);
});
