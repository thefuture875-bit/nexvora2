import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PostgresWorldRepository, toEmployee, toLlmCall, toTask } from '../lib/world/repository-postgres.ts';
import { SEED_EMPLOYEES } from '../lib/world/seed.ts';

/** A stand-in for `pg` that records SQL and answers from a queue of canned rows. */
class FakePg {
  readonly calls: { sql: string; values?: unknown[] }[] = [];
  private readonly answers: (Record<string, unknown>[] | Error)[];

  constructor(answers: (Record<string, unknown>[] | Error)[] = []) {
    this.answers = answers;
  }
  async query(sql: string, values?: unknown[]) {
    this.calls.push({ sql: sql.replace(/\s+/g, ' ').trim(), values });
    const next = this.answers.shift() ?? [];
    if (next instanceof Error) throw next;
    return { rows: next };
  }
}

const employeeRow = {
  id: '11111111-1111-1111-1111-111111111111',
  slug: 'ceo',
  name: 'Youssef',
  name_ar: 'يوسف',
  role: 'Chief Executive Officer',
  department: 'Executive',
  language: 'ar',
  system_prompt: 'be useful',
  provider: 'gemini',
  model: 'gemini-flash-latest',
  temperature: '0.40',
  max_output_tokens: 4000,
  fallback_chain: [{ provider: 'gemini', model: 'gemini-3.5-flash-lite' }],
  monthly_budget_usd: '5.0000',
  status: 'active',
  created_at: new Date('2026-12-27T00:00:00.000Z'),
  updated_at: new Date('2026-12-27T00:00:00.000Z'),
};

const taskRow = {
  id: '22222222-2222-2222-2222-222222222222',
  employee_id: employeeRow.id,
  title: 'Plan the week',
  brief: 'Ship Phase 0.',
  status: 'queued',
  input: { week: 1 },
  output: null,
  error: null,
  tokens_in: 0,
  tokens_out: 0,
  cost_usd: '0.000000',
  created_at: new Date('2026-12-27T00:00:00.000Z'),
  updated_at: new Date('2026-12-27T00:00:00.000Z'),
  started_at: null,
  finished_at: null,
};

test('rows coming out of pg map onto the domain types', () => {
  const employee = toEmployee(employeeRow);
  assert.equal(employee.monthlyBudgetUsd, 5);
  assert.equal(employee.nameAr, 'يوسف');
  assert.equal(employee.department, 'Executive');
  assert.equal(employee.language, 'ar');
  assert.equal(employee.temperature, 0.4);
  assert.equal(employee.createdAt, '2026-12-27T00:00:00.000Z');
  assert.deepEqual(employee.fallbackChain, [{ provider: 'gemini', model: 'gemini-3.5-flash-lite' }]);

  const task = toTask(taskRow);
  assert.deepEqual(task.input, { week: 1 });
  assert.equal(task.startedAt, null);
  assert.equal(task.costUsd, 0);

  const call = toLlmCall({
    id: 'c1',
    task_id: taskRow.id,
    employee_id: employeeRow.id,
    provider: 'gemini',
    model: 'gemini-flash-latest',
    attempt: 2,
    tokens_in: 1000,
    cached_tokens: 250,
    tokens_out: 500,
    cost_usd: '0.001234',
    latency_ms: 800,
    status: 'error',
    error: '429',
    created_at: new Date('2026-12-27T00:00:00.000Z'),
  });
  assert.equal(call.cachedTokens, 250);
  assert.equal(call.costUsd, 0.001234);
  assert.equal(call.status, 'error');
});

test('creating an employee sends the normalised values in column order', async () => {
  const db = new FakePg([[employeeRow]]);
  const created = await new PostgresWorldRepository(db).createEmployee(SEED_EMPLOYEES[0]);
  assert.equal(created.slug, 'ceo');
  const [statement] = db.calls;
  assert.match(statement.sql, /^insert into world_employees/);
  assert.deepEqual(statement.values, [
    'ceo',
    'Youssef',
    'يوسف',
    'Chief Executive Officer',
    'Executive',
    'ar',
    SEED_EMPLOYEES[0].systemPrompt,
    'gemini',
    'gemini-flash-latest',
    0.4,
    4000,
    JSON.stringify(SEED_EMPLOYEES[0].fallbackChain),
    2,
    'active',
  ]);
});

test('a duplicate slug and an unknown employee are reported as such', async () => {
  const duplicate = Object.assign(new Error('duplicate key value'), { code: '23505' });
  await assert.rejects(() => new PostgresWorldRepository(new FakePg([duplicate])).createEmployee(SEED_EMPLOYEES[0]), /already exists/);
  const foreignKey = Object.assign(new Error('violates foreign key'), { code: '23503' });
  await assert.rejects(
    () => new PostgresWorldRepository(new FakePg([foreignKey])).createTask({ employeeId: 'nope', title: 't', brief: 'b' }),
    /employee not found/,
  );
  await assert.rejects(
    () => new PostgresWorldRepository(new FakePg()).createTask({ employeeId: employeeRow.id as string, title: ' ', brief: 'b' }),
    /title is required/,
  );
});

test('claiming is a conditional update that returns null when it loses the race', async () => {
  const won = new FakePg([[{ ...taskRow, status: 'running' }]]);
  assert.equal((await new PostgresWorldRepository(won).claimTask(taskRow.id))?.status, 'running');
  assert.match(won.calls[0].sql, /where id = \$1 and status = 'queued'/);
  assert.equal(await new PostgresWorldRepository(new FakePg([[]])).claimTask(taskRow.id), null);
});

test('finishing reads the current status to explain a refusal', async () => {
  const moved = new FakePg([[], [{ status: 'queued' }]]);
  await assert.rejects(
    () => new PostgresWorldRepository(moved).completeTask(taskRow.id, { output: 'x', tokensIn: 1, tokensOut: 1, costUsd: 0 }),
    /cannot move from "queued" to "succeeded"/,
  );
  assert.match(moved.calls[1].sql, /select status from world_tasks where id = \$1/);
  const missing = new FakePg([[], []]);
  await assert.rejects(
    () => new PostgresWorldRepository(missing).failTask('gone', 'boom'),
    /task not found/,
  );
  const done = new FakePg([[{ ...taskRow, status: 'succeeded', output: 'x' }]]);
  assert.equal((await new PostgresWorldRepository(done).completeTask(taskRow.id, { output: 'x', tokensIn: 2, tokensOut: 3, costUsd: 0.5 }))?.status, 'succeeded');
  assert.deepEqual(done.calls[0].values, [taskRow.id, 'succeeded', 'x', 2, 3, 0.5]);
});

test('listTasks builds its filters and its limit as parameters', async () => {
  const db = new FakePg([[]]);
  await new PostgresWorldRepository(db).listTasks({ employeeId: employeeRow.id as string, status: 'running', limit: 5 });
  assert.match(db.calls[0].sql, /where employee_id = \$1 and status = \$2 order by created_at desc, id desc limit \$3/);
  assert.deepEqual(db.calls[0].values, [employeeRow.id, 'running', 5]);
  await new PostgresWorldRepository(new FakePg([[]])).listTasks({ limit: 9999 });
  const plain = new FakePg([[]]);
  await new PostgresWorldRepository(plain).listTasks({ limit: 9999 });
  assert.deepEqual(plain.calls[0].values, [500]);
});

test('spend comes back as a number even though numeric is a string', async () => {
  const db = new FakePg([[{ total: '1.234567' }]]);
  assert.equal(await new PostgresWorldRepository(db).spendSince(employeeRow.id as string, new Date('2026-12-01T00:00:00.000Z')), 1.234567);
  assert.deepEqual(db.calls[0].values, [employeeRow.id, '2026-12-01T00:00:00.000Z']);
  assert.equal(await new PostgresWorldRepository(new FakePg([[]])).spendSince(employeeRow.id as string, new Date()), 0);
});

test('a malformed id is not sent to the driver at all', async () => {
  const db = new FakePg();
  const repository = new PostgresWorldRepository(db);
  assert.equal(await repository.getTask('not-a-uuid'), null);
  assert.equal(await repository.getEmployee('not-a-uuid'), null);
  assert.equal(await repository.claimTask('not-a-uuid'), null);
  await assert.rejects(() => repository.failTask('not-a-uuid', 'boom'), /task not found/);
  assert.deepEqual(db.calls, []);
});

test('cancelling is a guarded update that explains a refusal', async () => {
  const won = new FakePg([[{ ...taskRow, status: 'cancelled', cancelled_at: new Date('2026-12-27T18:00:00.000Z') }]]);
  const task = await new PostgresWorldRepository(won).cancelTask(taskRow.id, 'cancelled by owner');
  assert.equal(task.status, 'cancelled');
  assert.ok(task.cancelledAt);
  assert.match(won.calls[0].sql, /where id = \$1 and status in \('queued', 'running'\)/);
  assert.deepEqual(won.calls[0].values, [taskRow.id, 'cancelled by owner']);

  const moved = new FakePg([[], [{ status: 'succeeded' }]]);
  await assert.rejects(
    () => new PostgresWorldRepository(moved).cancelTask(taskRow.id),
    /cannot move from "succeeded" to "cancelled"/,
  );
  const missing = new FakePg([[], []]);
  await assert.rejects(() => new PostgresWorldRepository(missing).cancelTask(taskRow.id), /task not found/);
});

test('recovery is one statement over stale running rows', async () => {
  const db = new FakePg([[{ ...taskRow, status: 'failed', error: 'abandoned' }]]);
  const cutoff = new Date('2026-12-27T17:00:00.000Z');
  const recovered = await new PostgresWorldRepository(db).recoverStaleRunning(cutoff, 'abandoned');
  assert.deepEqual(recovered.map((task) => task.id), [taskRow.id]);
  assert.match(db.calls[0].sql, /where status = 'running' and updated_at < \$1/);
  assert.deepEqual(db.calls[0].values, [cutoff.toISOString(), 'abandoned']);
});

test('a retry checks the original exists and inserts retry_of', async () => {
  const db = new FakePg([[{ id: taskRow.id }], [{ ...taskRow, retry_of: taskRow.id }]]);
  const task = await new PostgresWorldRepository(db).createTask({
    employeeId: employeeRow.id,
    title: 't',
    brief: 'b',
    retryOf: taskRow.id,
  });
  assert.equal(task.retryOf, taskRow.id);
  assert.match(db.calls[1].sql, /insert into world_tasks \(employee_id, title, brief, input, retry_of\)/);
  assert.equal(db.calls[1].values?.at(-1), taskRow.id);

  const missing = new FakePg([[]]);
  await assert.rejects(
    () => new PostgresWorldRepository(missing).createTask({ employeeId: employeeRow.id, title: 't', brief: 'b', retryOf: taskRow.id }),
    /task to retry not found/,
  );
});

test('task rows carry retry_of and cancelled_at', () => {
  const task = toTask({ ...taskRow, retry_of: taskRow.id, cancelled_at: new Date('2026-12-27T18:00:00.000Z') });
  assert.equal(task.retryOf, taskRow.id);
  assert.equal(task.cancelledAt, '2026-12-27T18:00:00.000Z');
  const plain = toTask(taskRow);
  assert.equal(plain.retryOf, null);
  assert.equal(plain.cancelledAt, null);
});
