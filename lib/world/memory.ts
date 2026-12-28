import type { WorldRepository } from './repository.ts';
import type { Employee, Run } from './types.ts';

/**
 * What the company already knows, handed to the next piece of work.
 *
 * Without this every task started cold: the same employee would re-derive the
 * same answer, contradict what it wrote last week, and never build on anything.
 * Two blocks are assembled here, both short enough to sit in a prompt:
 *
 *   priorWork  one employee's own finished work, for consistency
 *   priorRuns  the briefs the company has already been given, so the director
 *              does not plan the same work twice
 */

export const MEMORY_TASKS = 3;
export const MEMORY_CHARS = 420;
export const MEMORY_RUNS = 5;

const trim = (value: string, max: number): string => {
  const clean = value.replace(/\s+/g, ' ').trim();
  return clean.length <= max ? clean : `${clean.slice(0, max)}…`;
};

/** One employee's most recent finished work, newest first, or '' when there is none. */
export async function priorWork(
  repository: WorldRepository,
  employee: Pick<Employee, 'id' | 'name' | 'language'>,
  options: { limit?: number; chars?: number } = {},
): Promise<string> {
  const limit = options.limit ?? MEMORY_TASKS;
  const chars = options.chars ?? MEMORY_CHARS;
  const tasks = await repository.listTasks({ employeeId: employee.id, status: 'succeeded', limit: limit * 3 });
  const usable = tasks.filter((task) => task.output && task.kind !== 'review' && task.kind !== 'plan').slice(0, limit);
  if (usable.length === 0) return '';
  const lines = usable.map((task, index) => {
    const verdict = task.verdict ? ` — verdict: ${task.verdict}` : '';
    return `${index + 1}. "${trim(task.title, 90)}"${verdict}\n   ${trim(task.output ?? '', chars)}`;
  });
  return lines.join('\n');
}

/** The briefs the company has already worked on, so the director can avoid repeating them. */
export async function priorRuns(repository: WorldRepository, options: { limit?: number } = {}): Promise<string> {
  const limit = options.limit ?? MEMORY_RUNS;
  const runs = await repository.listRuns(limit * 2);
  const usable = runs.filter((run) => run.plan?.goal || run.output).slice(0, limit);
  if (usable.length === 0) return '';
  return usable
    .map((run: Run) => {
      const goal = run.plan?.goal ? trim(run.plan.goal, 160) : trim(run.brief, 160);
      return `- "${trim(run.title, 80)}" (${run.status}${run.verdict ? `, ${run.verdict}` : ''}): ${goal}`;
    })
    .join('\n');
}

/** The date in the words a prompt needs, so a model never has to guess what today is. */
export function todayLine(at: Date = new Date()): string {
  return at.toISOString().slice(0, 10);
}
