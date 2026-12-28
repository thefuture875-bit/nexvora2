import { ConflictError, NotFoundError } from './errors.ts';
import { assertTransition, employeeProblems, normalizeEmployee, usd } from './lifecycle.ts';
import type { WorldRepository } from './repository.ts';
import type { Employee, LlmCall, NewEmployee, NewLlmCall, NewRun, NewTask, Run, RunPlan, RunResult, RunUsage, Task, TaskFilter, TaskResult, Verdict } from './types.ts';

const copy = <T>(value: T): T => structuredClone(value);
const now = (): string => new Date().toISOString();

/**
 * An in-memory `WorldRepository` with the same rules as the Postgres one:
 * unique slugs, an existing employee for every task, one-shot claiming, legal
 * transitions only, and immutable copies on the way out. It exists so the whole
 * system can be built and tested with no database and no connection string.
 */
export class MemoryWorldRepository implements WorldRepository {
  private readonly employees = new Map<string, Employee>();
  private readonly slugIndex = new Map<string, string>();
  private readonly tasks = new Map<string, Task>();
  private readonly calls = new Map<string, LlmCall[]>();
  private readonly runs = new Map<string, Run>();

  constructor(seed: readonly NewEmployee[] = []) {
    for (const employee of seed) this.insertEmployee(employee);
  }

  private insertEmployee(input: NewEmployee): Employee {
    const problems = employeeProblems(input);
    if (problems.length) throw new ConflictError(problems.join('; '));
    const data = normalizeEmployee(input);
    if (this.slugIndex.has(data.slug)) throw new ConflictError(`employee slug "${data.slug}" already exists`);
    const timestamp = now();
    const employee: Employee = { id: crypto.randomUUID(), ...data, createdAt: timestamp, updatedAt: timestamp };
    this.employees.set(employee.id, employee);
    this.slugIndex.set(employee.slug, employee.id);
    return employee;
  }

  async createEmployee(input: NewEmployee): Promise<Employee> {
    return copy(this.insertEmployee(input));
  }

  async getEmployee(id: string): Promise<Employee | null> {
    const employee = this.employees.get(id);
    return employee ? copy(employee) : null;
  }

  async getEmployeeBySlug(slug: string): Promise<Employee | null> {
    const id = this.slugIndex.get(slug.trim().toLowerCase());
    return id ? this.getEmployee(id) : null;
  }

  async listEmployees(): Promise<Employee[]> {
    return [...this.employees.values()]
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .map(copy);
  }

  async createTask(input: NewTask): Promise<Task> {
    if (!this.employees.has(input.employeeId)) throw new NotFoundError('employee');
    const title = input.title?.trim();
    const brief = input.brief?.trim();
    if (!title) throw new ConflictError('task title is required');
    if (!brief) throw new ConflictError('task brief is required');
    const retryOf = input.retryOf?.trim() || null;
    if (retryOf && !this.tasks.has(retryOf)) throw new NotFoundError('task to retry');
    const timestamp = now();
    const task: Task = {
      id: crypto.randomUUID(),
      employeeId: input.employeeId,
      title,
      brief,
      status: 'queued',
      input: copy(input.input ?? {}),
      output: null,
      error: null,
      tokensIn: 0,
      tokensOut: 0,
      costUsd: 0,
      createdAt: timestamp,
      updatedAt: timestamp,
      startedAt: null,
      finishedAt: null,
      retryOf,
      cancelledAt: null,
      runId: input.runId ?? null,
      kind: input.kind ?? 'work',
      acceptance: input.acceptance ?? null,
      reviewedBy: null,
      verdict: null,
      reviewNotes: null,
      round: Math.max(1, Math.trunc(input.round ?? 1)),
    };
    this.tasks.set(task.id, task);
    return copy(task);
  }

  async getTask(id: string): Promise<Task | null> {
    const task = this.tasks.get(id);
    return task ? copy(task) : null;
  }

  async listTasks(filter: TaskFilter = {}): Promise<Task[]> {
    const limit = filter.limit && filter.limit > 0 ? Math.min(filter.limit, 500) : 50;
    return [...this.tasks.values()]
      .filter((task) => (filter.employeeId ? task.employeeId === filter.employeeId : true))
      .filter((task) => (filter.status ? task.status === filter.status : true))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id))
      .slice(0, limit)
      .map(copy);
  }

  async claimTask(id: string): Promise<Task | null> {
    const task = this.tasks.get(id);
    if (!task || task.status !== 'queued') return null;
    const timestamp = now();
    task.status = 'running';
    task.startedAt = timestamp;
    task.updatedAt = timestamp;
    return copy(task);
  }

  private running(id: string): Task {
    const task = this.tasks.get(id);
    if (!task) throw new NotFoundError('task');
    return task;
  }

  async completeTask(id: string, result: TaskResult): Promise<Task> {
    const task = this.running(id);
    assertTransition(task.status, 'succeeded');
    if (typeof result.output !== 'string') throw new ConflictError('task output must be a string');
    const timestamp = now();
    task.status = 'succeeded';
    task.output = result.output;
    task.error = null;
    task.tokensIn = Math.max(0, Math.trunc(result.tokensIn));
    task.tokensOut = Math.max(0, Math.trunc(result.tokensOut));
    task.costUsd = usd(result.costUsd);
    task.finishedAt = timestamp;
    task.updatedAt = timestamp;
    return copy(task);
  }

  async failTask(id: string, error: string): Promise<Task> {
    const task = this.running(id);
    assertTransition(task.status, 'failed');
    const timestamp = now();
    task.status = 'failed';
    task.error = error.trim() || 'unknown error';
    task.finishedAt = timestamp;
    task.updatedAt = timestamp;
    return copy(task);
  }

  async cancelTask(id: string, reason = 'cancelled by owner'): Promise<Task> {
    const task = this.running(id);
    assertTransition(task.status, 'cancelled');
    const timestamp = now();
    task.status = 'cancelled';
    task.error = reason.trim() || 'cancelled by owner';
    task.cancelledAt = timestamp;
    task.finishedAt = timestamp;
    task.updatedAt = timestamp;
    return copy(task);
  }

  async recoverStaleRunning(cutoff: Date, reason: string): Promise<Task[]> {
    const floor = cutoff.toISOString();
    const changed: Task[] = [];
    for (const task of this.tasks.values()) {
      if (task.status !== 'running' || task.updatedAt >= floor) continue;
      const timestamp = now();
      task.status = 'failed';
      task.error = reason.trim() || 'abandoned';
      task.finishedAt = timestamp;
      task.updatedAt = timestamp;
      changed.push(copy(task));
    }
    return changed;
  }

  async setTaskVerdict(id: string, verdict: Verdict, reviewedBy: string | null, notes: string | null): Promise<Task> {
    const task = this.tasks.get(id);
    if (!task) throw new NotFoundError('task');
    task.verdict = verdict;
    task.reviewedBy = reviewedBy;
    task.reviewNotes = notes;
    task.updatedAt = now();
    return copy(task);
  }

  async listRunTasks(runId: string): Promise<Task[]> {
    // Insertion order, not timestamp order: several steps of one run are created
    // inside the same millisecond, and a report that reads out of order is wrong.
    return [...this.tasks.values()].filter((task) => task.runId === runId).map(copy);
  }

  async createRun(input: NewRun): Promise<Run> {
    const title = input.title?.trim();
    const brief = input.brief?.trim();
    if (!title) throw new ConflictError('run title is required');
    if (!brief) throw new ConflictError('run brief is required');
    const timestamp = now();
    const run: Run = {
      id: crypto.randomUUID(),
      title,
      brief,
      status: 'queued',
      plan: null,
      output: null,
      error: null,
      verdict: null,
      tokensIn: 0,
      tokensOut: 0,
      costUsd: 0,
      createdAt: timestamp,
      updatedAt: timestamp,
      startedAt: null,
      finishedAt: null,
    };
    this.runs.set(run.id, run);
    return copy(run);
  }

  async getRun(id: string): Promise<Run | null> {
    const run = this.runs.get(id);
    return run ? copy(run) : null;
  }

  async listRuns(limit = 20): Promise<Run[]> {
    const capped = limit > 0 ? Math.min(limit, 500) : 20;
    return [...this.runs.values()]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id))
      .slice(0, capped)
      .map(copy);
  }

  async claimRun(id: string): Promise<Run | null> {
    const run = this.runs.get(id);
    if (!run || run.status !== 'queued') return null;
    const timestamp = now();
    run.status = 'running';
    run.startedAt = timestamp;
    run.updatedAt = timestamp;
    return copy(run);
  }

  private runningRun(id: string): Run {
    const run = this.runs.get(id);
    if (!run) throw new NotFoundError('run');
    return run;
  }

  async setRunPlan(id: string, plan: RunPlan): Promise<Run> {
    const run = this.runningRun(id);
    run.plan = copy(plan);
    run.updatedAt = now();
    return copy(run);
  }

  async addRunCost(id: string, usage: RunUsage): Promise<Run> {
    const run = this.runningRun(id);
    run.costUsd = usd(run.costUsd + usage.costUsd);
    run.tokensIn += Math.max(0, Math.trunc(usage.tokensIn));
    run.tokensOut += Math.max(0, Math.trunc(usage.tokensOut));
    run.updatedAt = now();
    return copy(run);
  }

  async finishRun(id: string, result: RunResult): Promise<Run> {
    const run = this.runningRun(id);
    assertTransition(run.status, 'succeeded');
    const timestamp = now();
    run.status = 'succeeded';
    run.output = result.output;
    run.verdict = result.verdict;
    run.error = null;
    run.finishedAt = timestamp;
    run.updatedAt = timestamp;
    return copy(run);
  }

  async failRun(id: string, error: string): Promise<Run> {
    const run = this.runningRun(id);
    assertTransition(run.status, 'failed');
    const timestamp = now();
    run.status = 'failed';
    run.error = error.trim() || 'unknown error';
    run.verdict = 'fail';
    run.finishedAt = timestamp;
    run.updatedAt = timestamp;
    return copy(run);
  }

  async recordLlmCall(input: NewLlmCall): Promise<LlmCall> {
    if (!this.tasks.has(input.taskId)) throw new NotFoundError('task');
    if (!this.employees.has(input.employeeId)) throw new NotFoundError('employee');
    if (!Number.isInteger(input.attempt) || input.attempt < 1) throw new ConflictError('attempt must be 1 or more');
    const call: LlmCall = {
      ...copy(input),
      id: crypto.randomUUID(),
      tokensIn: Math.max(0, Math.trunc(input.tokensIn)),
      cachedTokens: Math.max(0, Math.trunc(input.cachedTokens)),
      tokensOut: Math.max(0, Math.trunc(input.tokensOut)),
      costUsd: usd(input.costUsd),
      latencyMs: Math.max(0, Math.trunc(input.latencyMs)),
      error: input.error ?? null,
      createdAt: input.createdAt ?? now(),
    };
    const list = this.calls.get(call.taskId) ?? [];
    list.push(call);
    this.calls.set(call.taskId, list);
    return copy(call);
  }

  async listLlmCalls(taskId: string): Promise<LlmCall[]> {
    return [...(this.calls.get(taskId) ?? [])]
      .sort((a, b) => a.attempt - b.attempt || a.createdAt.localeCompare(b.createdAt))
      .map(copy);
  }

  async spendSince(employeeId: string, since: Date): Promise<number> {
    const floor = since.toISOString();
    let total = 0;
    for (const list of this.calls.values()) {
      for (const call of list) {
        if (call.employeeId === employeeId && call.createdAt >= floor) total += call.costUsd;
      }
    }
    return usd(total);
  }
}
