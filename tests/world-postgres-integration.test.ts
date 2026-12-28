import { test } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { MIGRATION_LOCK_KEY, readMigrations, runMigrations } from '../lib/world/migrate.ts';
import { PostgresWorldRepository } from '../lib/world/repository-postgres.ts';
import { seedEmployees } from '../lib/world/seed.ts';

/**
 * The migration runner and the task-control SQL against a real Postgres.
 *
 * Gated on WORLD_TEST_DATABASE_URL, which must point at a disposable server:
 * each test creates and drops its own database there. WORLD_DATABASE_URL is
 * read only to refuse when the two are the same, so a machine with production
 * configured cannot be reached by accident.
 */
const url = process.env.WORLD_TEST_DATABASE_URL;
const production = process.env.WORLD_DATABASE_URL;
const skip = !url
  ? 'set WORLD_TEST_DATABASE_URL to a disposable Postgres to run this'
  : url === production
    ? 'WORLD_TEST_DATABASE_URL points at WORLD_DATABASE_URL; refusing to touch it'
    : false;

const migrations = () => readMigrations(new URL('../lib/world/migrations/', import.meta.url).pathname);

async function scratch(): Promise<{ pool: pg.Pool; drop: () => Promise<void> }> {
  const admin = new pg.Client({ connectionString: url });
  await admin.connect();
  const name = `nexvora_test_${Date.now()}_${Math.floor(Math.random() * 1_000_000)}`;
  await admin.query(`create database ${name}`);
  const target = new URL(url as string);
  target.pathname = `/${name}`;
  const pool = new pg.Pool({ connectionString: target.toString(), max: 2 });
  let dropping = false;
  // The forced drop closes whatever socket is left, and the pool reports that on
  // a client nobody is waiting for. Left unhandled it becomes an uncaught
  // exception that node attributes to whichever test happens to be running, so
  // a clean teardown looks like a failure. While the test runs, a client error
  // is a real one and still fails it.
  pool.on('error', (error) => {
    if (!dropping) throw error;
  });
  return {
    pool,
    drop: async () => {
      dropping = true;
      await pool.end();
      await admin.query(`drop database if exists ${name} with (force)`);
      await admin.end();
    },
  };
}

test('migrations apply once, roll back cleanly, and refuse an edited file', { skip }, async () => {
  const { pool, drop } = await scratch();
  try {
    const all = migrations();
    assert.deepEqual(await runMigrations(pool, all), all.map((migration) => migration.version));
    assert.deepEqual(await runMigrations(pool, all), [], 'the second run applies nothing');

    const tables = await pool.query("select to_regclass('public.world_tasks') as name");
    assert.equal(tables.rows[0].name, 'world_tasks');

    const edited = all.map((migration) =>
      migration.version === all[0].version ? { ...migration, sql: `${migration.sql}\n-- edited after the fact` } : migration,
    );
    await assert.rejects(() => runMigrations(pool, edited), /changed after it was applied/);

    const bad = [...all, { version: '9999', name: 'bad', sql: 'create table world_should_not_exist (id int);\nselect 1 / 0;' }];
    await assert.rejects(() => runMigrations(pool, bad), /migration 9999_bad failed/);
    const left = await pool.query("select to_regclass('public.world_should_not_exist') as name");
    assert.equal(left.rows[0].name, null, 'the failed migration left nothing behind');

    const versions = await pool.query('select version from world_schema_migrations order by version');
    assert.deepEqual(
      versions.rows.map((row) => row.version),
      all.map((migration) => migration.version),
    );

    const blocker = await pool.connect();
    try {
      await blocker.query('select pg_advisory_lock($1)', [MIGRATION_LOCK_KEY]);
      await assert.rejects(
        () => runMigrations(pool, all, { lockTimeoutMs: 300 }),
        /another migration is running against this database/,
      );
    } finally {
      await blocker.query('select pg_advisory_unlock($1)', [MIGRATION_LOCK_KEY]);
      blocker.release();
    }
  } finally {
    await drop();
  }
});

test('cancellation, retry and recovery hold against the real schema', { skip }, async () => {
  const { pool, drop } = await scratch();
  try {
    await runMigrations(pool, migrations());
    await seedEmployees(pool);
    const repository = new PostgresWorldRepository(pool);
    const employee = (await repository.listEmployees()).find((entry) => entry.status === 'active');
    assert.ok(employee);

    const task = await repository.createTask({ employeeId: employee.id, title: 'Plan', brief: 'Ship it.' });
    assert.equal((await repository.claimTask(task.id))?.status, 'running');
    const cancelled = await repository.cancelTask(task.id, 'cancelled by owner');
    assert.equal(cancelled.status, 'cancelled');
    assert.equal(cancelled.error, 'cancelled by owner');
    assert.ok(cancelled.cancelledAt);
    assert.equal(cancelled.output, null, 'a cancelled task needs no output');
    assert.equal(await repository.claimTask(task.id), null);
    await assert.rejects(
      () => repository.completeTask(task.id, { output: 'late', tokensIn: 1, tokensOut: 1, costUsd: 0 }),
      /cannot move from "cancelled" to "succeeded"/,
    );

    const retry = await repository.createTask({ employeeId: employee.id, title: 'Plan', brief: 'Ship it.', retryOf: task.id });
    assert.equal(retry.retryOf, task.id);
    assert.equal(retry.status, 'queued');
    await assert.rejects(
      () =>
        repository.createTask({
          employeeId: employee.id,
          title: 'Plan',
          brief: 'Ship it.',
          retryOf: '00000000-0000-0000-0000-000000000000',
        }),
      /task to retry not found/,
    );

    const stale = await repository.createTask({ employeeId: employee.id, title: 'Stale', brief: 'x' });
    await repository.claimTask(stale.id);
    await pool.query("update world_tasks set updated_at = now() - interval '1 hour' where id = $1", [stale.id]);
    const recovered = await repository.recoverStaleRunning(new Date(Date.now() - 60_000), 'abandoned: no progress');
    assert.deepEqual(recovered.map((entry) => entry.id), [stale.id]);
    assert.equal((await repository.getTask(stale.id))?.status, 'failed');
    assert.equal((await repository.getTask(stale.id))?.error, 'abandoned: no progress');
    assert.deepEqual(await repository.recoverStaleRunning(new Date(Date.now() - 60_000), 'abandoned'), []);

    const fresh = await repository.createTask({ employeeId: employee.id, title: 'Fresh', brief: 'x' });
    await repository.claimTask(fresh.id);
    assert.deepEqual(await repository.recoverStaleRunning(new Date(Date.now() - 60_000), 'abandoned'), []);
    assert.equal((await repository.getTask(fresh.id))?.status, 'running');

    const statusCheck = await pool.query(
      "select pg_get_constraintdef(oid) as def from pg_constraint where conname = 'world_tasks_status_check'",
    );
    assert.match(statusCheck.rows[0].def, /cancelled/, 'the status constraint accepts a cancelled task');
    const outcomeCheck = await pool.query(
      "select pg_get_constraintdef(oid) as def from pg_constraint where conname = 'world_tasks_outcome'",
    );
    assert.match(outcomeCheck.rows[0].def, /cancelled/);
  } finally {
    await drop();
  }
});
