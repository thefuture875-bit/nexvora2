/**
 * The office: what each person is doing right now, read from rows.
 *
 * Nothing in this file animates anything. It turns `world_tasks` and
 * `world_llm_calls` into one small record per employee, and the room draws that
 * record. The rules are deliberately blunt, because a character that moves
 * without a row behind it is a lie about what the company is doing:
 *
 *   idle      nothing queued and nothing running, or a run nobody has touched
 *             for `STALE_RUNNING_MS` (a serverless instance died mid-run)
 *   thinking  a task is queued, or is running with no model answer recorded yet
 *   working   the task is running and at least one attempt has already come back
 *             (so the second attempt of a fallback is on screen, honestly)
 *   done      a task succeeded inside the done window
 *   failed    a task failed inside the done window
 *
 * "done" and "failed" are deliberately short-lived: the character sits back down
 * a couple of minutes after the run, and the panel keeps the history.
 */

import { classifyDatabaseError, databaseTarget, type ConsoleFailure } from './diagnostics.ts';
import { STALE_TASK_MS, monthStart } from './lifecycle.ts';
import type { WorldRepository } from './repository.ts';
import type { Language, Task, TaskStatus } from './types.ts';

export const OFFICE_STATES = ['idle', 'thinking', 'working', 'done', 'failed'] as const;
export type OfficeState = (typeof OFFICE_STATES)[number];

/** How long a finished run keeps its character in the done or failed pose. */
export const DONE_WINDOW_MS = 2 * 60_000;

/** A running task untouched for this long is treated as abandoned, not as work in progress. */
export const STALE_RUNNING_MS = STALE_TASK_MS;

/** How far back the office looks for each person's current task, across the whole company. */
export const OFFICE_TASK_SCAN = 120;

/** How many of a person's own tasks the panel lists. */
export const RECENT_PER_EMPLOYEE = 5;

export type OfficeTask = {
  id: string;
  title: string;
  status: TaskStatus;
  costUsd: number;
  tokensIn: number;
  tokensOut: number;
  createdAt: string;
  finishedAt: string | null;
};

export type OfficeEmployee = {
  id: string;
  slug: string;
  name: string;
  nameAr: string;
  role: string;
  department: string;
  language: Language;
  state: OfficeState;
  /** The task the state is about, or null when there is nothing to point at. */
  task: { id: string; title: string; status: TaskStatus } | null;
  /** When the current state began, so a client can age it without asking again. */
  since: string | null;
  spentMonthUsd: number;
  monthlyBudgetUsd: number;
  recent: OfficeTask[];
};

export type OfficeView = {
  now: string;
  doneWindowMs: number;
  staleRunningMs: number;
  employees: OfficeEmployee[];
};

function ageMs(iso: string | null, now: Date): number {
  if (!iso) return Number.POSITIVE_INFINITY;
  const at = Date.parse(iso);
  return Number.isFinite(at) ? now.getTime() - at : Number.POSITIVE_INFINITY;
}

/** The task the office should show for a person: work in flight first, then the newest one. */
export function activeTaskOf(tasks: readonly Task[]): Task | null {
  for (const task of tasks) {
    if (task.status === 'queued' || task.status === 'running') return task;
  }
  return tasks[0] ?? null;
}

/**
 * The state one person is in, from their current task and how many attempts it has.
 *
 * `calls` is only read for a running task: it is what separates "the model is
 * still thinking" from "an attempt came back and another is on its way".
 */
export function stateForTask(task: Task | null, calls: number, now: Date = new Date()): OfficeState {
  if (!task) return 'idle';
  const finished = task.finishedAt ?? task.updatedAt;
  switch (task.status) {
    case 'queued':
      return 'thinking';
    case 'running':
      if (ageMs(task.updatedAt, now) > STALE_RUNNING_MS) return 'idle';
      return calls > 0 ? 'working' : 'thinking';
    case 'succeeded':
      return ageMs(finished, now) <= DONE_WINDOW_MS ? 'done' : 'idle';
    case 'failed':
    case 'cancelled':
      return ageMs(finished, now) <= DONE_WINDOW_MS ? 'failed' : 'idle';
    default:
      return 'idle';
  }
}

/** When the state a task represents began. */
export function sinceForTask(task: Task | null): string | null {
  if (!task) return null;
  if (task.status === 'running') return task.startedAt ?? task.updatedAt;
  if (task.status === 'succeeded' || task.status === 'failed' || task.status === 'cancelled') return task.finishedAt ?? task.updatedAt;
  return task.createdAt;
}

function toOfficeTask(task: Task): OfficeTask {
  return {
    id: task.id,
    title: task.title,
    status: task.status,
    costUsd: task.costUsd,
    tokensIn: task.tokensIn,
    tokensOut: task.tokensOut,
    createdAt: task.createdAt,
    finishedAt: task.finishedAt,
  };
}

/**
 * Everything the room and the panel need, in one read.
 *
 * The panel draws from this same object, so it can never show a state the room
 * is not showing: there is one answer per person per poll, not two.
 */
export async function buildOfficeView(
  repository: WorldRepository,
  options: { now?: Date } = {},
): Promise<OfficeView> {
  const now = options.now ?? new Date();
  const employees = await repository.listEmployees();
  const tasks = await repository.listTasks({ limit: OFFICE_TASK_SCAN });

  const byEmployee = new Map<string, Task[]>();
  for (const task of tasks) {
    const list = byEmployee.get(task.employeeId);
    if (list) list.push(task);
    else byEmployee.set(task.employeeId, [task]);
  }

  const rows: OfficeEmployee[] = [];
  for (const employee of employees) {
    const own = byEmployee.get(employee.id) ?? [];
    const current = activeTaskOf(own);
    // Only a running task needs its attempts read: they are what makes it "working".
    const calls = current && current.status === 'running' ? (await repository.listLlmCalls(current.id)).length : 0;
    const state = stateForTask(current, calls, now);
    const spentMonthUsd = await repository.spendSince(employee.id, monthStart(now));
    rows.push({
      id: employee.id,
      slug: employee.slug,
      name: employee.name,
      nameAr: employee.nameAr,
      role: employee.role,
      department: employee.department,
      language: employee.language,
      state,
      task: current ? { id: current.id, title: current.title, status: current.status } : null,
      since: sinceForTask(current),
      spentMonthUsd,
      monthlyBudgetUsd: employee.monthlyBudgetUsd,
      recent: own.slice(0, RECENT_PER_EMPLOYEE).map(toOfficeTask),
    });
  }

  return { now: now.toISOString(), doneWindowMs: DONE_WINDOW_MS, staleRunningMs: STALE_RUNNING_MS, employees: rows };
}

/** What the office page and its poll route draw: the room, the "no database" state, or why the read failed. */
export type OfficeStateResult =
  | { status: 'ready'; view: OfficeView }
  | { status: 'no_database' }
  | { status: 'failed'; failure: ConsoleFailure };

export type OfficeStateOptions = {
  /** A thunk, because building the repository can throw too (an unreadable connection string). */
  repository: () => WorldRepository | null;
  now?: Date;
  env?: Record<string, string | undefined>;
  log?: (line: string) => void;
};

/**
 * A database that cannot be read is a state the office draws, not an exception it throws.
 *
 * This is the same treatment the console got in the diagnostics change: the
 * reason goes to the deployment log with its code, and the page says the same
 * thing in plain words in both languages.
 */
export async function loadOfficeState(options: OfficeStateOptions): Promise<OfficeStateResult> {
  const env = options.env ?? process.env;
  const target = databaseTarget(env);
  try {
    const repository = options.repository();
    if (!repository) return { status: 'no_database' };
    return { status: 'ready', view: await buildOfficeView(repository, { now: options.now }) };
  } catch (error) {
    const failure = classifyDatabaseError(error, target);
    (options.log ?? ((line: string) => console.error(line)))(
      `[world] office could not read the database: kind=${failure.kind} code=${failure.code ?? 'none'} target=${failure.target ?? 'unknown'} :: ${failure.detail}`,
    );
    return { status: 'failed', failure };
  }
}
