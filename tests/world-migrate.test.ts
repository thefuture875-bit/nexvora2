import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planMigrations, parseMigrationFilename, readMigrations, runMigrations, type Migration } from '../lib/world/migrate.ts';

/** Records every statement and pretends to be the migrations table. */
class FakeDb {
  readonly statements: { sql: string; values?: unknown[] }[] = [];
  readonly applied: string[] = [];
  failOn?: RegExp;
  async query(sql: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }> {
    this.statements.push({ sql, values });
    if (this.failOn?.test(sql)) throw new Error('boom');
    if (/^select version from world_schema_migrations/.test(sql.trim())) {
      return { rows: this.applied.map((version) => ({ version })) };
    }
    if (/^insert into world_schema_migrations/.test(sql.trim())) {
      this.applied.push(String(values?.[0]));
    }
    return { rows: [] };
  }
}

const migrations: Migration[] = [
  { version: '0002', name: 'second', sql: 'select 2' },
  { version: '0001', name: 'first', sql: 'select 1' },
];

test('filenames carry the version, anything else is ignored', () => {
  assert.deepEqual(parseMigrationFilename('0001_world.sql'), { version: '0001', name: 'world' });
  assert.deepEqual(parseMigrationFilename('0012_add_memory.sql'), { version: '0012', name: 'add_memory' });
  for (const bad of ['world.sql', '1_world.sql', '0001-world.sql', '0001_World.sql', '0001_world.SQL', 'README.md']) {
    assert.equal(parseMigrationFilename(bad), null, bad);
  }
});

test('the repo ships one readable migration', () => {
  const found = readMigrations(new URL('../lib/world/migrations/', import.meta.url).pathname);
  assert.ok(found.length >= 1);
  assert.equal(found[0].version, '0001');
  assert.equal(found[0].name, 'world');
  assert.match(found[0].sql, /create table if not exists world_employees/);
  assert.deepEqual(found.map((migration) => migration.version), [...found.map((m) => m.version)].sort());
});

test('planning skips applied versions and orders the rest', () => {
  assert.deepEqual(planMigrations([], migrations).map((m) => m.version), ['0001', '0002']);
  assert.deepEqual(planMigrations(['0001'], migrations).map((m) => m.version), ['0002']);
  assert.deepEqual(planMigrations(['0001', '0002'], migrations), []);
  assert.deepEqual(planMigrations(['9999'], migrations).map((m) => m.version), ['0001', '0002']);
});

test('each migration runs in its own transaction and is recorded', async () => {
  const db = new FakeDb();
  const log: string[] = [];
  const applied = await runMigrations(db, migrations, (line) => log.push(line));
  assert.deepEqual(applied, ['0001', '0002']);
  assert.deepEqual(log, ['applied 0001_first', 'applied 0002_second']);
  assert.deepEqual(db.applied, ['0001', '0002']);
  const sql = db.statements.map((statement) => statement.sql.trim());
  assert.match(sql[0], /^create table if not exists world_schema_migrations/);
  assert.deepEqual(
    sql.filter((statement) => ['begin', 'commit', 'rollback'].includes(statement)),
    ['begin', 'commit', 'begin', 'commit'],
  );
  const order = sql.map((statement, index) => ({ statement, index }));
  const firstSelect = order.find((entry) => entry.statement === 'select 1');
  const firstInsert = order.find((entry) => entry.statement.startsWith('insert into world_schema_migrations'));
  assert.ok(firstSelect && firstInsert && firstSelect.index < firstInsert.index, 'sql runs before its version is recorded');
});

test('a second run applies nothing', async () => {
  const db = new FakeDb();
  await runMigrations(db, migrations);
  const before = db.statements.length;
  assert.deepEqual(await runMigrations(db, migrations), []);
  assert.equal(db.statements.length, before + 2, 'only the tracking table and the applied-version read run again');
});

test('a failing migration rolls back and names itself', async () => {
  const db = new FakeDb();
  db.failOn = /select 2/;
  await assert.rejects(() => runMigrations(db, migrations), /migration 0002_second failed: boom/);
  const sql = db.statements.map((statement) => statement.sql.trim());
  assert.ok(sql.includes('rollback'));
  assert.deepEqual(db.applied, ['0001'], 'the failed version is not recorded');
  assert.ok(!sql.includes('commit') || sql.lastIndexOf('commit') < sql.lastIndexOf('rollback'));
});
