import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { WorldError } from './errors.ts';

/** One SQL migration, versioned by the numeric prefix of its filename. */
export type Migration = { version: string; name: string; sql: string };

/** The slice of a `pg` client the runner needs, so tests can pass a fake. */
export type MigrationClient = {
  query(sql: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
};

/**
 * A pool, not a connection. `runMigrations` takes one connection out of it for
 * the whole run, because `begin`/`commit` on a pool can land on different
 * connections and roll nothing back.
 */
export type MigrationPool = {
  connect(): Promise<MigrationClient & { release(): void }>;
};

export type MigrationOptions = {
  log?: (line: string) => void;
  /** Advisory lock key; two runs with the same key cannot migrate one database at once. */
  lockKey?: number;
  /** How long to wait for another run to release the lock before giving up. */
  lockTimeoutMs?: number;
};

/** Fixed key for `pg_advisory_lock`, so concurrent deploys queue instead of racing. */
export const MIGRATION_LOCK_KEY = 2026122801;
export const DEFAULT_LOCK_TIMEOUT_MS = 10_000;
const LOCK_POLL_MS = 250;

const FILE = /^(\d{3,})_([a-z0-9_]+)\.sql$/;

/** `0001_world.sql` -> `{ version: '0001', name: 'world' }`. Anything else is rejected. */
export function parseMigrationFilename(file: string): { version: string; name: string } | null {
  const match = FILE.exec(file);
  return match ? { version: match[1], name: match[2] } : null;
}

/** Read every `NNNN_name.sql` in a directory, ordered by version. */
export function readMigrations(dir: string): Migration[] {
  const migrations: Migration[] = [];
  for (const file of readdirSync(dir).sort()) {
    const parsed = parseMigrationFilename(file);
    if (!parsed) continue;
    migrations.push({ ...parsed, sql: readFileSync(join(dir, file), 'utf8') });
  }
  return migrations.sort((a, b) => a.version.localeCompare(b.version));
}

/** The migrations not applied yet, in version order. */
export function planMigrations(applied: readonly string[], migrations: readonly Migration[]): Migration[] {
  const done = new Set(applied);
  return [...migrations].filter((migration) => !done.has(migration.version)).sort((a, b) => a.version.localeCompare(b.version));
}

/** A hash of the SQL, so an edited migration is caught instead of silently skipped. */
export function checksumOf(sql: string): string {
  return createHash('sha256').update(sql).digest('hex');
}

const TRACKING_TABLE = `create table if not exists world_schema_migrations (
  version text primary key,
  name text not null,
  checksum text,
  applied_at timestamptz not null default now()
)`;

/** The checksum column arrived after the first databases did, so it is added in place. */
const TRACKING_CHECKSUM = 'alter table world_schema_migrations add column if not exists checksum text';

type AppliedRow = { version: string; name: string; checksum: string | null };

function isPool(db: MigrationClient | MigrationPool): db is MigrationPool {
  return typeof (db as MigrationPool).connect === 'function';
}

async function readApplied(client: MigrationClient): Promise<AppliedRow[]> {
  const { rows } = await client.query('select version, name, checksum from world_schema_migrations');
  return rows.map((row) => ({
    version: String(row.version),
    name: row.name === null || row.name === undefined ? '' : String(row.name),
    checksum: row.checksum === null || row.checksum === undefined ? null : String(row.checksum),
  }));
}

/**
 * Refuse to run when a migration already applied has changed, because editing
 * history leaves every database that ran the old text in an unknown state.
 * A row written before checksums existed has none: record today's value once,
 * which enables drift detection from then on.
 */
async function verifyChecksums(
  client: MigrationClient,
  applied: readonly AppliedRow[],
  migrations: readonly Migration[],
  log: (line: string) => void,
): Promise<void> {
  const byVersion = new Map(migrations.map((migration) => [migration.version, migration]));
  for (const row of applied) {
    const migration = byVersion.get(row.version);
    if (!migration) {
      throw new WorldError(`migration ${row.version} is recorded as applied but no longer exists in the migrations directory`);
    }
    const expected = checksumOf(migration.sql);
    if (row.checksum === null) {
      await client.query('update world_schema_migrations set checksum = $2 where version = $1 and checksum is null', [row.version, expected]);
      log(`recorded checksum for ${row.version}_${migration.name}`);
      continue;
    }
    if (row.checksum !== expected) {
      throw new WorldError(
        `migration ${row.version}_${migration.name} changed after it was applied (checksum mismatch); add a new migration instead of editing this one`,
      );
    }
  }
}

async function acquireLock(client: MigrationClient, key: number, timeoutMs: number): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const { rows } = await client.query('select pg_try_advisory_lock($1) as locked', [key]);
    const locked = rows[0]?.locked;
    if (locked === true || locked === 't' || locked === 1) return;
    if (Date.now() >= deadline) {
      throw new WorldError(`another migration is running against this database (advisory lock ${key}); try again when it finishes`);
    }
    await delay(LOCK_POLL_MS);
  }
}

async function releaseLock(client: MigrationClient, key: number): Promise<void> {
  try {
    await client.query('select pg_advisory_unlock($1)', [key]);
  } catch {
    // A dropped connection releases its advisory lock on its own.
  }
}

async function rollbackQuietly(client: MigrationClient): Promise<void> {
  try {
    await client.query('rollback');
  } catch {
    // The original error is the one worth reporting.
  }
}

/**
 * Apply every pending migration, each in its own transaction, recording the
 * version and a checksum in `world_schema_migrations`. Running it twice applies
 * nothing the second time.
 *
 * The run holds one connection for its whole life and takes a Postgres advisory
 * lock first, so two deploys cannot apply the same migration at once and a
 * failure cannot leave half a schema behind. Pass a pool and the runner takes a
 * connection itself; pass a client (tests, or an already-open connection) and
 * it uses that one.
 */
export async function runMigrations(
  db: MigrationClient | MigrationPool,
  migrations: readonly Migration[],
  options: MigrationOptions | ((line: string) => void) = {},
): Promise<string[]> {
  const opts: MigrationOptions = typeof options === 'function' ? { log: options } : options;
  const log = opts.log ?? (() => {});
  const lockKey = opts.lockKey ?? MIGRATION_LOCK_KEY;
  const lockTimeoutMs = opts.lockTimeoutMs ?? DEFAULT_LOCK_TIMEOUT_MS;

  const owned = isPool(db);
  const client: MigrationClient & { release?: () => void } = owned ? await db.connect() : db;
  let locked = false;

  try {
    await acquireLock(client, lockKey, lockTimeoutMs);
    locked = true;

    await client.query(TRACKING_TABLE);
    await client.query(TRACKING_CHECKSUM);

    const appliedRows = await readApplied(client);
    await verifyChecksums(client, appliedRows, migrations, log);

    const pending = planMigrations(appliedRows.map((row) => row.version), migrations);
    const applied: string[] = [];
    for (const migration of pending) {
      await client.query('begin');
      try {
        await client.query(migration.sql);
        await client.query('insert into world_schema_migrations (version, name, checksum) values ($1, $2, $3)', [
          migration.version,
          migration.name,
          checksumOf(migration.sql),
        ]);
        await client.query('commit');
      } catch (error) {
        await rollbackQuietly(client);
        throw new WorldError(
          `migration ${migration.version}_${migration.name} failed: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
      applied.push(migration.version);
      log(`applied ${migration.version}_${migration.name}`);
    }
    return applied;
  } finally {
    if (locked) await releaseLock(client, lockKey);
    if (owned && client.release) client.release();
  }
}
