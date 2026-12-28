import type { Employee, LlmCall, NewEmployee, NewLlmCall, NewTask, Task, TaskFilter, TaskResult } from './types.ts';

/**
 * Everything the rest of NEXVORA AI WORLD is allowed to know about storage.
 *
 * Two implementations satisfy it: `MemoryWorldRepository` for tests and local
 * work, and `PostgresWorldRepository` for a real database. Swapping one for the
 * other is a constructor call, not a refactor: no caller imports a driver.
 */
export interface WorldRepository {
  createEmployee(input: NewEmployee): Promise<Employee>;
  getEmployee(id: string): Promise<Employee | null>;
  getEmployeeBySlug(slug: string): Promise<Employee | null>;
  listEmployees(): Promise<Employee[]>;

  createTask(input: NewTask): Promise<Task>;
  getTask(id: string): Promise<Task | null>;
  listTasks(filter?: TaskFilter): Promise<Task[]>;
  /** Move a queued task to running. Returns null when another caller already claimed it. */
  claimTask(id: string): Promise<Task | null>;
  /** Finish a running task. Throws NotFoundError or InvalidTransitionError. */
  completeTask(id: string, result: TaskResult): Promise<Task>;
  /** Fail a running task. Throws NotFoundError or InvalidTransitionError. */
  failTask(id: string, error: string): Promise<Task>;
  /** Cancel a queued or running task. Throws NotFoundError or InvalidTransitionError. */
  cancelTask(id: string, reason?: string): Promise<Task>;
  /** Fail every running task whose last update is older than `cutoff`, in one statement. */
  recoverStaleRunning(cutoff: Date, reason: string): Promise<Task[]>;

  recordLlmCall(input: NewLlmCall): Promise<LlmCall>;
  listLlmCalls(taskId: string): Promise<LlmCall[]>;
  /** Total USD this employee has spent since `since`, for the monthly budget check. */
  spendSince(employeeId: string, since: Date): Promise<number>;
}
