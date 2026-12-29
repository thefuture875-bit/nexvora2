/**
 * Apply the world migrations and seed the first employee.
 *
 *   WORLD_DATABASE_URL=postgres://... node --experimental-strip-types scripts/world-migrate.ts
 *
 * `DATABASE_URL` is accepted as a fallback name. `--dry-run` lists what would be
 * applied without connecting to anything. `--migrations-only` applies the SQL
 * and leaves every employee row alone, which is what a schema change on a live
 * company wants: the seed would otherwise also refresh prompts and limits on
 * rows that already exist. Nothing in the build, the tests or the site runs
 * this file: it is only ever started by hand.
 */
import pg from 'pg';
import { readMigrations } from '../lib/world/migrate.ts';
import { SEED_EMPLOYEES, seedProblems } from '../lib/world/seed.ts';
import { migrateDatabase, parseMigrateArgs } from '../lib/world/migrate-database.ts';
import { databaseUrlFromEnv } from '../lib/world/env.ts';

const MIGRATIONS_DIR = new URL('../lib/world/migrations/', import.meta.url).pathname;

/** `postgres://user:secret@host/db` -> `host/db`, so the log never carries a password. */
export function describeTarget(url: string): string {
  try {
    const parsed = new URL(url);
    return `${parsed.hostname}${parsed.port ? `:${parsed.port}` : ''}${parsed.pathname}`;
  } catch {
    return '(unparseable connection string)';
  }
}

async function main(): Promise<number> {
  const args = process.argv.slice(2);
  const migrations = readMigrations(MIGRATIONS_DIR);

  let request;
  try {
    request = parseMigrateArgs(args);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    return 1;
  }

  if (request.seed) {
    const problems = seedProblems(SEED_EMPLOYEES);
    if (problems.length) {
      console.error(`seed data is invalid:\n- ${problems.join('\n- ')}`);
      return 1;
    }
  }

  if (request.dryRun) {
    console.log(`migrations in ${MIGRATIONS_DIR}:`);
    for (const migration of migrations) console.log(`  ${migration.version}_${migration.name}`);
    if (request.seed) {
      for (const employee of SEED_EMPLOYEES) {
        console.log(`  ${employee.slug}: ${employee.nameAr} / ${employee.name}, ${employee.role}, ${employee.department}, ${employee.language}, $${employee.monthlyBudgetUsd}/month`);
      }
    } else {
      console.log('seeding skipped: --migrations-only');
    }
    console.log('dry run: nothing was applied and no database was contacted.');
    return 0;
  }

  const url = databaseUrlFromEnv();
  if (!url) {
    console.error('no database configured: set WORLD_DATABASE_URL (or DATABASE_URL) to a Postgres connection string.');
    console.error('to see what would be applied without a database: --dry-run');
    return 1;
  }

  console.log(`target: ${describeTarget(url)}`);
  const pool = new pg.Pool({ connectionString: url, max: 2, connectionTimeoutMillis: 15_000 });
  try {
    const outcome = await migrateDatabase(pool, migrations, { seed: request.seed, log: (line) => console.log(line) });
    console.log(outcome.applied.length ? `${outcome.applied.length} migration(s) applied` : 'schema already up to date');
    if (!request.seed) {
      console.log('seeding skipped: --migrations-only');
      return 0;
    }
    for (const seeded of outcome.seeded) {
      const state = seeded.created ? 'seeded' : seeded.replaced ? 'replaced placeholder' : seeded.refreshed ? 'refreshed settings' : 'already present';
      console.log(`${state}: ${seeded.slug}`);
    }
    return 0;
  } finally {
    await pool.end();
  }
}

main().then(
  (code) => process.exit(code),
  (error: unknown) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  },
);
