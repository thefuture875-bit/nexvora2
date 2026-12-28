/**
 * What the operator asked `scripts/world-migrate.ts` to do, and the one place
 * that carries it out.
 *
 * The script is a shell: it reads the arguments, finds the connection string and
 * prints. Everything it decides is here, so the decision is tested without a
 * database and without spawning a process.
 *
 * `--migrations-only` exists because the two halves have different blast
 * radius. Migrations change the schema and nothing else. The seed also writes
 * employee rows: it inserts the eight on a fresh database, and on an existing
 * one it refreshes the prompt, temperature and output cap from the roster
 * (`seedEmployees`). An operator applying a schema migration to a live company
 * may want the first and not the second.
 */
import { runMigrations, type Migration, type MigrationClient, type MigrationPool } from './migrate.ts';
import { SEED_EMPLOYEES, seedEmployees, type SeedOutcome } from './seed.ts';
import { WorldError } from './errors.ts';

export const MIGRATE_USAGE = 'usage: world-migrate [--dry-run] [--migrations-only]';

/** A pool that can also answer a query itself, which is what `pg.Pool` is. */
export type MigrateDatabase = MigrationPool & MigrationClient;

export type MigrateRequest = {
  /** List the migrations and the seed, then stop without connecting. */
  dryRun: boolean;
  /** False when `--migrations-only`: apply SQL, leave every employee row alone. */
  seed: boolean;
};

/** `--dry-run` and `--migrations-only`; anything else is refused rather than ignored. */
export function parseMigrateArgs(argv: readonly string[]): MigrateRequest {
  const flags = new Set(argv);
  const known = new Set(['--dry-run', '--migrations-only']);
  const unknown = [...flags].filter((flag) => !known.has(flag));
  if (unknown.length) throw new WorldError(`unknown argument ${unknown[0]}; ${MIGRATE_USAGE}`);
  return { dryRun: flags.has('--dry-run'), seed: !flags.has('--migrations-only') };
}

export type MigrateOutcome = {
  /** Versions applied by this run, in order. Empty when the schema was already current. */
  applied: string[];
  /** One entry per seed employee, or empty when seeding was skipped. */
  seeded: SeedOutcome[];
};

export type MigrateOptions = {
  /** Default true: the historical behaviour of the script. */
  seed?: boolean;
  log?: (line: string) => void;
  lockKey?: number;
  lockTimeoutMs?: number;
};

/**
 * Apply the pending migrations, then seed unless told not to.
 *
 * The migration half is `runMigrations` unchanged: one connection, the advisory
 * lock, a checksum check against every row already recorded, and one
 * transaction per file. `--migrations-only` skips only the second half.
 */
export async function migrateDatabase(
  db: MigrateDatabase,
  migrations: readonly Migration[],
  options: MigrateOptions = {},
): Promise<MigrateOutcome> {
  const applied = await runMigrations(db, migrations, {
    log: options.log,
    lockKey: options.lockKey,
    lockTimeoutMs: options.lockTimeoutMs,
  });
  if (options.seed === false) return { applied, seeded: [] };
  const seeded = await seedEmployees(db, SEED_EMPLOYEES);
  return { applied, seeded };
}
