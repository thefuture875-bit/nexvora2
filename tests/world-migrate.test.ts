import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  checksumOf,
  planMigrations,
  parseMigrationFilename,
  readMigrations,
  runMigrations,
  type Migration,
} from '../lib/world/migrate.ts';

type Applied = { version: string; name: string; checksum: string | null };

/** Records every statement and pretends to be the migrations table. */
class FakeDb {
  readonly statements: { sql: string; values?: unknown[] }[] = [];
  readonly applied: Applied[] = [];
  failOn?: RegExp;
  lockAvailable = true;
  unlocks = 0;
  backfills = 0;

  async query(sql: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }> {
    this.statements.push({ sql, values });
    if (this.failOn?.test(sql)) throw new Error('boom');
    if (/pg_try_advisory_lock/.test(sql)) return { rows: [{ locked: this.lockAvailable }] };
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
    if (/^update world_schema_migrations set checksum/.test(sql.trim())) {
      const row = this.applied.find((entry) => entry.version === values?.[0]);
      if (row) row.checksum = String(values?.[1]);
      this.backfills += 1;
    }
    return { rows: [] };
  }
}

/** A pool that hands out one connection and records its release. */
class FakePool {
  readonly connection = new FakeDb();
  connects = 0;
  releases = 0;

  async connect(): Promise<FakeDb & { release: () => void }> {
    this.connects += 1;
    const connection = this.connection as FakeDb & { release?: () => void };
    connection.release = () => {
      this.releases += 1;
    };
    return connection as FakeDb & { release: () => void };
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

test('the repo ships readable migrations in order', () => {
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

test('each migration runs in its own transaction and is recorded with its checksum', async () => {
  const db = new FakeDb();
  const log: string[] = [];
  const applied = await runMigrations(db, migrations, (line) => log.push(line));
  assert.deepEqual(applied, ['0001', '0002']);
  assert.deepEqual(log, ['applied 0001_first', 'applied 0002_second']);
  assert.deepEqual(db.applied.map((row) => row.version), ['0001', '0002']);
  assert.deepEqual(
    db.applied.map((row) => row.checksum),
    [checksumOf('select 1'), checksumOf('select 2')],
  );
  const sql = db.statements.map((statement) => statement.sql.trim());
  assert.ok(sql[0].startsWith('select pg_try_advisory_lock'), 'the lock comes before anything else');
  assert.deepEqual(
    sql.filter((statement) => ['begin', 'commit', 'rollback'].includes(statement)),
    ['begin', 'commit', 'begin', 'commit'],
  );
  const order = sql.map((statement, index) => ({ statement, index }));
  const firstSelect = order.find((entry) => entry.statement === 'select 1');
  const firstInsert = order.find((entry) => entry.statement.startsWith('insert into world_schema_migrations'));
  assert.ok(firstSelect && firstInsert && firstSelect.index < firstInsert.index, 'sql runs before its version is recorded');
  assert.equal(db.unlocks, 1, 'the advisory lock is released');
});

test('a second run applies nothing and verifies what is already there', async () => {
  const db = new FakeDb();
  await runMigrations(db, migrations);
  const before = db.statements.length;
  assert.deepEqual(await runMigrations(db, migrations), []);
  const sql = db.statements.slice(before).map((statement) => statement.sql.trim());
  assert.ok(!sql.includes('begin'), 'nothing is applied twice');
  assert.ok(sql.some((statement) => statement.startsWith('select version, name, checksum')), 'applied versions are read');
  assert.equal(db.unlocks, 2);
});

test('a failing migration rolls back and names itself', async () => {
  const db = new FakeDb();
  db.failOn = /select 2/;
  await assert.rejects(() => runMigrations(db, migrations), /migration 0002_second failed: boom/);
  const sql = db.statements.map((statement) => statement.sql.trim());
  assert.ok(sql.includes('rollback'));
  assert.deepEqual(db.applied.map((row) => row.version), ['0001'], 'the failed version is not recorded');
  assert.ok(!sql.includes('commit') || sql.lastIndexOf('commit') < sql.lastIndexOf('rollback'));
  assert.equal(db.unlocks, 1, 'the lock is released even when a migration fails');
});

test('an edited migration is refused instead of skipped', async () => {
  const db = new FakeDb();
  db.applied.push({ version: '0001', name: 'first', checksum: 'not-the-checksum' });
  await assert.rejects(() => runMigrations(db, migrations), /0001_first changed after it was applied/);
  assert.ok(!db.statements.some((statement) => statement.sql.trim() === 'begin'), 'nothing is applied on a mismatch');
  assert.equal(db.unlocks, 1);
});

test('a row written before checksums existed is recorded once, then verified', async () => {
  const db = new FakeDb();
  db.applied.push({ version: '0001', name: 'first', checksum: null });
  const applied = await runMigrations(db, migrations);
  assert.deepEqual(applied, ['0002']);
  assert.equal(db.backfills, 1);
  assert.equal(db.applied.find((row) => row.version === '0001')?.checksum, checksumOf('select 1'));
});

test('a recorded migration that no longer exists is refused', async () => {
  const db = new FakeDb();
  db.applied.push({ version: '0009', name: 'gone', checksum: checksumOf('select 9') });
  await assert.rejects(() => runMigrations(db, migrations), /0009 is recorded as applied but no longer exists/);
});

test('a pool is used through exactly one connection, which is released', async () => {
  const pool = new FakePool();
  const applied = await runMigrations(pool, migrations);
  assert.deepEqual(applied, ['0001', '0002']);
  assert.equal(pool.connects, 1);
  assert.equal(pool.releases, 1);
  const sql = pool.connection.statements.map((statement) => statement.sql.trim());
  assert.ok(sql[0].startsWith('select pg_try_advisory_lock'));
  assert.ok(sql.includes('begin') && sql.includes('commit'));
  assert.equal(pool.connection.unlocks, 1);
});

test('a held lock stops the run before anything is applied', async () => {
  const db = new FakeDb();
  db.lockAvailable = false;
  await assert.rejects(
    () => runMigrations(db, migrations, { lockTimeoutMs: 0 }),
    /another migration is running against this database/,
  );
  assert.ok(!db.statements.some((statement) => statement.sql.trim() === 'begin'));
  assert.equal(db.unlocks, 0, 'a lock that was never taken is not released');
});

test('a pool releases its connection when the lock cannot be taken', async () => {
  const pool = new FakePool();
  pool.connection.lockAvailable = false;
  await assert.rejects(() => runMigrations(pool, migrations, { lockTimeoutMs: 0 }), /another migration is running/);
  assert.equal(pool.releases, 1);
});
