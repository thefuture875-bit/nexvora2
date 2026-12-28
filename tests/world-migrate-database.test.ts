import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checksumOf, type Migration } from '../lib/world/migrate.ts';
import { migrateDatabase, parseMigrateArgs, type MigrateDatabase } from '../lib/world/migrate-database.ts';

type Applied = { version: string; name: string; checksum: string | null };

/** Records every statement and pretends to be the migrations table and the roster. */
class FakePool implements MigrateDatabase {
  readonly statements: { sql: string; values?: unknown[] }[] = [];
  readonly applied: Applied[] = [];
  connects = 0;
  locks = 0;
  unlocks = 0;

  async query(sql: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }> {
    this.statements.push({ sql, values });
    if (/pg_try_advisory_lock/.test(sql)) {
      this.locks += 1;
      return { rows: [{ locked: true }] };
    }
    if (/pg_advisory_unlock/.test(sql)) {
      this.unlocks += 1;
      return { rows: [] };
    }
    if (/^select version, name, checksum from world_schema_migrations/.test(sql.trim())) {
      return { rows: this.applied.map((row) => ({ ...row })) };
    }
    if (/^insert into world_schema_migrations/.test(sql.trim())) {
      this.applied.push({ version: String(values?.[0]), name: String(values?.[1]), checksum: String(values?.[2]) });
    }
    if (/^insert into world_employees/.test(sql.trim())) return { rows: [{ id: 'employee-id' }] };
    return { rows: [] };
  }

  async connect(): Promise<{ query: (sql: string, values?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }>; release: () => void }> {
    this.connects += 1;
    return { query: (sql, values) => this.query(sql, values), release: () => {} };
  }

  /** Only the statements that write an employee row, which is what `--migrations-only` must avoid. */
  employeeWrites(): string[] {
    return this.statements.filter((entry) => /^(insert into|update) world_employees/.test(entry.sql.trim())).map((entry) => entry.sql);
  }
}

const MIGRATIONS: Migration[] = [
  { version: '0001', name: 'world', sql: 'create table if not exists world_employees (id uuid primary key);' },
  { version: '0004', name: 'task_control', sql: 'alter table world_tasks add column if not exists retry_of uuid;' },
];

test('no arguments means migrate and seed, the behaviour the script always had', () => {
  assert.deepEqual(parseMigrateArgs([]), { dryRun: false, seed: true });
});

test('--dry-run is read on its own, and with --migrations-only', () => {
  assert.deepEqual(parseMigrateArgs(['--dry-run']), { dryRun: true, seed: true });
  assert.deepEqual(parseMigrateArgs(['--migrations-only', '--dry-run']), { dryRun: true, seed: false });
});

test('--migrations-only turns the seed off', () => {
  assert.deepEqual(parseMigrateArgs(['--migrations-only']), { dryRun: false, seed: false });
});

test('an argument nobody implements is refused, not ignored', () => {
  assert.throws(() => parseMigrateArgs(['--skip-seed']), /unknown argument --skip-seed/);
  assert.throws(() => parseMigrateArgs(['--migrations-only', '--force']), /unknown argument --force/);
});

test('--migrations-only applies the pending SQL and writes no employee row', async () => {
  const pool = new FakePool();
  pool.applied.push({ version: '0001', name: 'world', checksum: checksumOf(MIGRATIONS[0].sql) });

  const outcome = await migrateDatabase(pool, MIGRATIONS, { seed: false });

  assert.deepEqual(outcome.applied, ['0004']);
  assert.deepEqual(outcome.seeded, []);
  assert.deepEqual(pool.employeeWrites(), []);
  assert.ok(
    pool.statements.some((entry) => entry.sql.trim() === MIGRATIONS[1].sql),
    'the pending migration was sent to the database',
  );
});

test('the migrations-only path still takes the advisory lock and releases it', async () => {
  const pool = new FakePool();

  await migrateDatabase(pool, MIGRATIONS, { seed: false });

  assert.equal(pool.locks, 1);
  assert.equal(pool.unlocks, 1);
  assert.equal(pool.connects, 1, 'one connection for the whole run, as the runner requires');
});

test('the migrations-only path still refuses a migration that changed after it was applied', async () => {
  const pool = new FakePool();
  pool.applied.push({ version: '0001', name: 'world', checksum: checksumOf('create table world_employees (id text);') });

  await assert.rejects(() => migrateDatabase(pool, MIGRATIONS, { seed: false }), /checksum mismatch/);
  assert.deepEqual(pool.employeeWrites(), []);
  assert.deepEqual(pool.applied.map((row) => row.version), ['0001'], 'nothing new was recorded');
});

test('the default path still seeds, and a failed migration never reaches the seed', async () => {
  const seeded = new FakePool();
  const outcome = await migrateDatabase(seeded, MIGRATIONS);
  assert.deepEqual(outcome.applied, ['0001', '0004']);
  assert.equal(outcome.seeded.length, 8, 'the whole roster is reported');
  assert.ok(seeded.employeeWrites().length >= 8, 'one insert per seed employee');

  const broken = new FakePool();
  broken.applied.push({ version: '0001', name: 'world', checksum: checksumOf('create table world_employees (id int);') });
  await assert.rejects(() => migrateDatabase(broken, MIGRATIONS), /checksum mismatch/);
  assert.deepEqual(broken.employeeWrites(), []);
});
