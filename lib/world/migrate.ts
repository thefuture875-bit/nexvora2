import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { WorldError } from './errors.ts';

/** One SQL migration, versioned by the numeric prefix of its filename. */
export type Migration = { version: string; name: string; sql: string };

/** The slice of a `pg` client the runner needs, so tests can pass a fake. */
export type MigrationClient = {
  query(sql: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
};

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

const TRACKING_TABLE = `create table if not exists world_schema_migrations (
  version text primary key,
  name text not null,
  applied_at timestamptz not null default now()
)`;

/**
 * Apply every pending migration, each in its own transaction, recording the
 * version in `world_schema_migrations`. Running it twice applies nothing the
 * second time. Returns the versions applied by this call.
 */
export async function runMigrations(
  db: MigrationClient,
  migrations: readonly Migration[],
  log: (line: string) => void = () => {},
): Promise<string[]> {
  await db.query(TRACKING_TABLE);
  const { rows } = await db.query('select version from world_schema_migrations');
  const pending = planMigrations(rows.map((row) => String(row.version)), migrations);
  const applied: string[] = [];
  for (const migration of pending) {
    await db.query('begin');
    try {
      await db.query(migration.sql);
      await db.query('insert into world_schema_migrations (version, name) values ($1, $2)', [migration.version, migration.name]);
      await db.query('commit');
    } catch (error) {
      await db.query('rollback');
      throw new WorldError(
        `migration ${migration.version}_${migration.name} failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    applied.push(migration.version);
    log(`applied ${migration.version}_${migration.name}`);
  }
  return applied;
}
