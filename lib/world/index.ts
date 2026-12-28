/**
 * Public surface of the world data layer. Everything outside `lib/world`
 * imports from here, and nothing outside it imports a database driver.
 */
export * from './types.ts';
export * from './errors.ts';
export * from './lifecycle.ts';
export { MemoryWorldRepository } from './repository-memory.ts';
export { PostgresWorldRepository, createPostgresRepository } from './repository-postgres.ts';
export type { WorldRepository } from './repository.ts';
export { SEED_EMPLOYEES, seedEmployees, seedProblems } from './seed.ts';
export { DEFAULT_LOCK_TIMEOUT_MS, MIGRATION_LOCK_KEY, checksumOf, planMigrations, readMigrations, runMigrations } from './migrate.ts';
export type { Migration, MigrationClient, MigrationOptions, MigrationPool } from './migrate.ts';
export { firstParam, isUuid } from './ids.ts';
export { databaseUrlFromEnv, createRepositoryFromEnv } from './env.ts';
export * from './ai/index.ts';
export { runTask } from './run-task.ts';
export type { RunTaskDeps, RunTaskOutcome } from './run-task.ts';
export { runBrief, chooseReviewer, mechanicalReport, DEFAULT_MAX_STEPS, DEFAULT_MAX_REVISIONS, DEFAULT_MAX_RUN_COST_USD, DEFAULT_MAX_RUN_MS } from './run-brief.ts';
export type { RunBriefDeps, RunBriefOutcome, StepOutcome, StepStatus } from './run-brief.ts';
export * from './hard-work.ts';
export { priorWork, priorRuns, todayLine } from './memory.ts';
