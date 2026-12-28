/**
 * Run one owner brief end to end from the terminal: plan, steps, reviews, report.
 *
 *   WORLD_DATABASE_URL='postgres://...' GEMINI_API_KEY='...' \
 *     node --experimental-strip-types scripts/world-run-brief.ts \
 *       --title "Pricing for the launch" --brief "..." [--brief-file path]
 *
 *   ... --run-id <uuid>        # run a run that already exists and is queued
 *   ... WORLD_TIMEOUT_MS=20000 # shorten the per-attempt timeout
 *   ... WORLD_MAX_STEPS=3 WORLD_MAX_RUN_MS=180000 WORLD_MAX_RUN_COST_USD=0.2
 *
 * It prints the record as it goes: every task with its verdict and its cost, and
 * the report at the end. Nothing in the build, the tests or the site runs this
 * file.
 */
import { readFileSync } from 'node:fs';
import { databaseUrlFromEnv } from '../lib/world/env.ts';
import { createPostgresRepository } from '../lib/world/repository-postgres.ts';
import { runBrief } from '../lib/world/run-brief.ts';

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

function numberFromEnv(name: string): number | undefined {
  const value = Number(process.env[name]);
  return Number.isFinite(value) && value > 0 ? value : undefined;
}

async function main(): Promise<number> {
  const url = databaseUrlFromEnv();
  if (!url) {
    console.error('no database configured: set WORLD_DATABASE_URL (or DATABASE_URL) to a Postgres connection string.');
    return 1;
  }
  const repository = createPostgresRepository(url);
  try {
    let runId = arg('run-id');
    if (!runId) {
      const brief = arg('brief') ?? (arg('brief-file') ? readFileSync(String(arg('brief-file')), 'utf8') : undefined);
      if (!brief?.trim()) {
        console.error('pass --brief "what the owner wants" (or --brief-file path, or --run-id <uuid>).');
        return 1;
      }
      const run = await repository.createRun({ title: (arg('title') ?? brief).slice(0, 120), brief });
      runId = run.id;
      console.log(`created run ${run.id}`);
    }

    const outcome = await runBrief(runId, {
      repository,
      fetch: globalThis.fetch,
      timeoutMs: numberFromEnv('WORLD_TIMEOUT_MS'),
      maxSteps: numberFromEnv('WORLD_MAX_STEPS'),
      maxRevisions: numberFromEnv('WORLD_MAX_REVISIONS'),
      maxRunCostUsd: numberFromEnv('WORLD_MAX_RUN_COST_USD'),
      maxRunMs: numberFromEnv('WORLD_MAX_RUN_MS'),
    });
    if (!outcome.ran) {
      console.log(`run ${runId} was already claimed by another run; nothing was done.`);
      return 0;
    }
    const tasks = await repository.listRunTasks(runId);
    console.log(`\nrun ${runId}: ${outcome.run?.status ?? 'unknown'} (${outcome.run?.verdict ?? 'no verdict'}), cost ${(outcome.run?.costUsd ?? 0).toFixed(6)} USD`);
    for (const task of tasks) {
      const calls = await repository.listLlmCalls(task.id);
      const models = [...new Set(calls.filter((call) => call.status === 'ok').map((call) => call.model))].join(', ') || 'no answer';
      console.log(
        `  ${task.kind.padEnd(8)} ${task.status.padEnd(9)} ${(task.verdict ?? '-').padEnd(10)} ${task.title} — ${models} — ${task.costUsd.toFixed(6)} USD${task.error ? ` (${task.error})` : ''}`,
      );
      if (task.reviewNotes) console.log(`           ${task.reviewNotes}`);
    }
    if (outcome.run?.error) console.error(`\nfailed: ${outcome.run.error}`);
    if (outcome.run?.output) console.log('\n--- report ---\n' + outcome.run.output);
    return outcome.run?.status === 'succeeded' ? 0 : 1;
  } finally {
    await repository.close();
  }
}

main().then(
  (code) => process.exit(code),
  (error: unknown) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  },
);
