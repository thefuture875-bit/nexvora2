/**
 * Run one task end to end from the terminal, on a real database and a real key.
 *
 *   WORLD_DATABASE_URL='postgres://...' GEMINI_API_KEY='...' \
 *     node --experimental-strip-types scripts/world-run-task.ts --slug ceo --brief "Plan the first week."
 *
 *   ... --task-id <uuid>     # run a task that already exists and is queued
 *   ... --title "..."        # optional title when creating one (defaults to the brief)
 *   ... WORLD_TIMEOUT_MS=20000 to shorten the per-attempt timeout
 *
 * Nothing in the build, the tests or the site runs this file.
 */
import { createPostgresRepository } from '../lib/world/repository-postgres.ts';
import { databaseUrlFromEnv } from '../lib/world/env.ts';
import { runTask } from '../lib/world/run-task.ts';

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

async function main(): Promise<number> {
  const url = databaseUrlFromEnv();
  if (!url) {
    console.error('no database configured: set WORLD_DATABASE_URL (or DATABASE_URL) to a Postgres connection string.');
    return 1;
  }
  const timeoutMs = Number(process.env.WORLD_TIMEOUT_MS) || undefined;
  const repository = createPostgresRepository(url);
  try {
    let taskId = arg('task-id');
    if (!taskId) {
      const slug = arg('slug') ?? 'ceo';
      const brief = arg('brief');
      if (!brief) {
        console.error('pass --brief "what the employee should do" (or --task-id <uuid>).');
        return 1;
      }
      const employee = await repository.getEmployeeBySlug(slug);
      if (!employee) {
        console.error(`no employee with slug "${slug}"; run scripts/world-migrate.ts first.`);
        return 1;
      }
      const task = await repository.createTask({
        employeeId: employee.id,
        title: (arg('title') ?? brief).slice(0, 120),
        brief,
      });
      taskId = task.id;
      console.log(`created task ${task.id} for ${employee.slug} (${employee.provider}/${employee.model})`);
    }

    const outcome = await runTask(taskId, { repository, fetch: globalThis.fetch, timeoutMs });
    if (!outcome.ran) {
      console.log(`task ${taskId} was already claimed by another run; nothing was done.`);
      return 0;
    }
    const task = outcome.task;
    if (!task) {
      console.error(`task ${taskId} disappeared.`);
      return 1;
    }
    const calls = await repository.listLlmCalls(task.id);
    console.log(`task ${task.id}: ${task.status}`);
    for (const call of calls) {
      console.log(`  attempt ${call.attempt} ${call.provider}/${call.model} ${call.status} ${call.latencyMs}ms ${call.costUsd.toFixed(6)} USD${call.error ? ` (${call.error})` : ''}`);
    }
    console.log(`  tokens in ${task.tokensIn}, out ${task.tokensOut}, cost ${task.costUsd.toFixed(6)} USD`);
    if (task.status === 'succeeded') {
      console.log('\n--- output ---\n' + (task.output ?? ''));
      return 0;
    }
    console.error(`\nfailed: ${task.error ?? 'unknown error'}`);
    return 1;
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
