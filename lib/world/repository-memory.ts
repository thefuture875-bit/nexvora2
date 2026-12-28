import { ConflictError, NotFoundError } from './errors.ts';
import { assertTransition, employeeProblems, normalizeEmployee, usd } from './lifecycle.ts';
import type { WorldRepository } from './repository.ts';
import type { Employee, LlmCall, NewEmployee, NewLlmCall, NewTask, Task, TaskFilter, TaskResult } from './types.ts';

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
