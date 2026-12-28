import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classifyDatabaseError, databaseTarget, redactCredentials } from '../lib/world/diagnostics.ts';
import { loadConsoleState } from '../lib/world/console.ts';
import { MemoryWorldRepository } from '../lib/world/repository-memory.ts';
import { SEED_EMPLOYEES } from '../lib/world/seed.ts';
import type { WorldRepository } from '../lib/world/repository.ts';

const withCode = (code: string, message: string) => Object.assign(new Error(message), { code });
const URL_WITH_PASSWORD = 'postgresql://neondb_owner:sup3rSecretValue@ep-dark-field-bmwazjhb.eu-central-1.aws.neon.tech/neondb?sslmode=require';

test('every failure the console can name maps from the code the driver raised', () => {
  const cases: Array<[unknown, string]> = [
    [withCode('42P01', 'relation "world_employees" does not exist'), 'missing_tables'],
    [withCode('42703', 'column "name_ar" does not exist'), 'outdated_schema'],
    [withCode('3D000', 'database "neondb" does not exist'), 'missing_database'],
    [withCode('28P01', 'password authentication failed for user "neondb_owner"'), 'auth'],
    [withCode('28000', 'no pg_hba.conf entry'), 'auth'],
    [withCode('ENOTFOUND', 'getaddrinfo ENOTFOUND db.invalid'), 'unreachable'],
    [withCode('ECONNREFUSED', 'connect ECONNREFUSED 127.0.0.1:5432'), 'unreachable'],
    [withCode('ETIMEDOUT', 'connect ETIMEDOUT'), 'unreachable'],
    [withCode('ERR_INVALID_URL', 'Invalid URL'), 'bad_url'],
    [withCode('22P02', 'invalid input syntax for type uuid: "abc"'), 'invalid_id'],
    [withCode('XX000', 'something new'), 'unknown'],
    [new Error('no code at all'), 'unknown'],
    ['a thrown string', 'unknown'],
  ];
  for (const [error, kind] of cases) {
    assert.equal(classifyDatabaseError(error).kind, kind, `expected ${kind}`);
  }
  const missing = classifyDatabaseError(withCode('42P01', 'relation "world_tasks" does not exist'));
  assert.equal(missing.code, '42P01');
  assert.match(missing.detail, /world_tasks/);
});

test('the target shown to the owner is host and database, never the credentials', () => {
  const target = databaseTarget({ WORLD_DATABASE_URL: URL_WITH_PASSWORD });
  assert.equal(target, 'ep-dark-field-bmwazjhb.eu-central-1.aws.neon.tech/neondb');
  assert.doesNotMatch(target ?? '', /neondb_owner|sup3rSecretValue|sslmode/);
  assert.equal(databaseTarget({ DATABASE_URL: URL_WITH_PASSWORD }), target, 'DATABASE_URL is the documented fallback');
  assert.equal(databaseTarget({ WORLD_DATABASE_URL: '   ' }), null);
  assert.equal(databaseTarget({ WORLD_DATABASE_URL: 'not a url' }), null);
  assert.equal(databaseTarget({}), null);
});

test('a message is safe to log even when it quotes the connection string', () => {
  const redacted = redactCredentials(`could not connect: ${URL_WITH_PASSWORD} (password=sup3rSecretValue)`);
  assert.doesNotMatch(redacted, /sup3rSecretValue/);
  assert.match(redacted, /postgresql:\/\/\*\*\*@/);
  assert.match(redacted, /password=\*\*\*/);
  assert.equal(redactCredentials('relation "world_tasks" does not exist'), 'relation "world_tasks" does not exist');
});

test('a working database gives the page the console', async () => {
  const state = await loadConsoleState({
    lang: 'ar',
    repository: () => new MemoryWorldRepository(SEED_EMPLOYEES),
    env: { WORLD_DATABASE_URL: URL_WITH_PASSWORD },
  });
  assert.equal(state.status, 'ready');
  assert.equal(state.status === 'ready' && state.view.employees.length, SEED_EMPLOYEES.length);
  assert.equal(state.status === 'ready' && state.view.lang, 'ar');
});

test('no connection string is its own state, not a failure', async () => {
  const state = await loadConsoleState({ repository: () => null, env: {} });
  assert.equal(state.status, 'no_database');
});

test('a failed read becomes a page state with the kind, the code and the target, and one log line', async () => {
  const lines: string[] = [];
  const repository = (() => {
    throw withCode('42P01', 'relation "world_employees" does not exist');
  }) as unknown as () => WorldRepository | null;
  const state = await loadConsoleState({
    repository,
    env: { WORLD_DATABASE_URL: URL_WITH_PASSWORD },
    log: (line) => lines.push(line),
  });
  assert.equal(state.status, 'failed');
  if (state.status !== 'failed') return;
  assert.equal(state.failure.kind, 'missing_tables');
  assert.equal(state.failure.code, '42P01');
  assert.equal(state.failure.target, 'ep-dark-field-bmwazjhb.eu-central-1.aws.neon.tech/neondb');
  assert.equal(lines.length, 1);
  assert.match(lines[0], /kind=missing_tables code=42P01 target=ep-dark-field/);
  assert.doesNotMatch(lines[0], /sup3rSecretValue/, 'the log line never carries the password');
});

test('a query that fails at read time is caught the same way, not thrown', async () => {
  const lines: string[] = [];
  const memory = new MemoryWorldRepository(SEED_EMPLOYEES);
  memory.listTasks = async () => {
    throw withCode('ECONNREFUSED', 'connect ECONNREFUSED 10.0.0.1:5432');
  };
  const state = await loadConsoleState({
    repository: () => memory,
    env: { WORLD_DATABASE_URL: URL_WITH_PASSWORD },
    log: (line) => lines.push(line),
  });
  assert.equal(state.status, 'failed');
  assert.equal(state.status === 'failed' && state.failure.kind, 'unreachable');
  assert.equal(lines.length, 1);
});

test('a malformed task id is answered without touching the database', async () => {
  const memory = new MemoryWorldRepository(SEED_EMPLOYEES);
  let asked = 0;
  memory.getTask = async () => {
    asked += 1;
    throw new Error('getTask must not be called for a malformed id');
  };
  const state = await loadConsoleState({ taskId: 'not-a-uuid', repository: () => memory, env: {} });
  assert.equal(state.status, 'ready');
  assert.equal(state.status === 'ready' && state.view.selected, null);
  assert.equal(asked, 0);
});
