import pg from 'pg';
import { ConflictError, InvalidTransitionError, NotFoundError, WorldError } from './errors.ts';
import { employeeProblems, normalizeEmployee, usd } from './lifecycle.ts';
import { isUuid } from './ids.ts';
import type { WorldRepository } from './repository.ts';
import type { Employee, Language, LlmCall, ModelRef, NewEmployee, NewLlmCall, NewRun, NewTask, Provider, Run, RunPlan, RunResult, RunUsage, Task, TaskFilter, TaskKind, TaskResult, Verdict } from './types.ts';

/** The slice of a `pg` client this repository needs, so tests can pass a fake. */
export type Queryable = {
  query(sql: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
};

const EMPLOYEE_COLUMNS =
  'id, slug, name, name_ar, role, department, language, system_prompt, provider, model, temperature, max_output_tokens, fallback_chain, monthly_budget_usd, status, created_at, updated_at';
const TASK_COLUMNS =
  'id, employee_id, title, brief, status, input, output, error, tokens_in, tokens_out, cost_usd, created_at, updated_at, started_at, finished_at, retry_of, cancelled_at, run_id, kind, acceptance, reviewed_by, verdict, review_notes, round';
const RUN_COLUMNS =
  'id, title, brief, status, plan, output, error, verdict, tokens_in, tokens_out, cost_usd, created_at, updated_at, started_at, finished_at';
const CALL_COLUMNS =
  'id, task_id, employee_id, provider, model, attempt, tokens_in, cached_tokens, tokens_out, cost_usd, latency_ms, status, error, created_at';

const iso = (value: unknown): string => {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'string') return new Date(value).toISOString();
  throw new WorldError(`expected a timestamp, got ${typeof value}`);
};
const isoOrNull = (value: unknown): string | null => (value === null || value === undefined ? null : iso(value));
const num = (value: unknown): number => (typeof value === 'number' ? value : Number(value ?? 0));
const str = (value: unknown): string => (typeof value === 'string' ? value : String(value ?? ''));
const strOrNull = (value: unknown): string | null => (value === null || value === undefined ? null : str(value));

function modelRefs(value: unknown): ModelRef[] {
  if (Array.isArray(value)) return value as ModelRef[];
  if (typeof value === 'string') {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? (parsed as ModelRef[]) : [];
  }
  return [];
}

export function toEmployee(row: Record<string, unknown>): Employee {
  return {
    id: str(row.id),
    slug: str(row.slug),
    name: str(row.name),
    nameAr: str(row.name_ar),
    role: str(row.role),
    department: str(row.department),
    language: str(row.language) as Language,
    systemPrompt: str(row.system_prompt),
    provider: str(row.provider) as Provider,
    model: str(row.model),
    temperature: num(row.temperature),
    maxOutputTokens: num(row.max_output_tokens),
    fallbackChain: modelRefs(row.fallback_chain),
    monthlyBudgetUsd: usd(num(row.monthly_budget_usd)),
    status: str(row.status) as Employee['status'],
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
  };
}

export function toTask(row: Record<string, unknown>): Task {
  const input = row.input;
  return {
    id: str(row.id),
    employeeId: str(row.employee_id),
    title: str(row.title),
    brief: str(row.brief),
    status: str(row.status) as Task['status'],
    input: typeof input === 'string' ? (JSON.parse(input) as Record<string, unknown>) : ((input as Record<string, unknown>) ?? {}),
    output: strOrNull(row.output),
    error: strOrNull(row.error),
    tokensIn: num(row.tokens_in),
    tokensOut: num(row.tokens_out),
    costUsd: usd(num(row.cost_usd)),
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
    startedAt: isoOrNull(row.started_at),
    finishedAt: isoOrNull(row.finished_at),
    retryOf: strOrNull(row.retry_of),
    cancelledAt: isoOrNull(row.cancelled_at),
    runId: strOrNull(row.run_id),
    kind: (str(row.kind) || 'work') as TaskKind,
    acceptance: strOrNull(row.acceptance),
    reviewedBy: strOrNull(row.reviewed_by),
    verdict: (strOrNull(row.verdict) as Verdict | null) ?? null,
    reviewNotes: strOrNull(row.review_notes),
    round: Math.max(1, Math.trunc(num(row.round ?? 1))),
  };
}

export function toRun(row: Record<string, unknown>): Run {
  const plan = row.plan;
  return {
    id: str(row.id),
    title: str(row.title),
    brief: str(row.brief),
    status: str(row.status) as Run['status'],
    plan: typeof plan === 'string' ? (JSON.parse(plan) as RunPlan) : ((plan as RunPlan | null) ?? null),
    output: strOrNull(row.output),
    error: strOrNull(row.error),
    verdict: (strOrNull(row.verdict) as Verdict | null) ?? null,
    tokensIn: num(row.tokens_in),
    tokensOut: num(row.tokens_out),
    costUsd: usd(num(row.cost_usd)),
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
    startedAt: isoOrNull(row.started_at),
    finishedAt: isoOrNull(row.finished_at),
  };
}

export function toLlmCall(row: Record<string, unknown>): LlmCall {
  return {
    id: str(row.id),
    taskId: str(row.task_id),
    employeeId: str(row.employee_id),
    provider: str(row.provider) as Provider,
    model: str(row.model),
    attempt: num(row.attempt),
    tokensIn: num(row.tokens_in),
    cachedTokens: num(row.cached_tokens),
    tokensOut: num(row.tokens_out),
    costUsd: usd(num(row.cost_usd)),
    latencyMs: num(row.latency_ms),
    status: str(row.status) as LlmCall['status'],
    error: strOrNull(row.error),
    createdAt: iso(row.created_at),
  };
}

const pgCode = (error: unknown): string => (typeof error === 'object' && error !== null ? String((error as { code?: unknown }).code ?? '') : '');

/** The Postgres-backed `WorldRepository`. One migration file owns the tables. */
export class PostgresWorldRepository implements WorldRepository {
  private readonly db: Queryable;

  constructor(db: Queryable) {
    this.db = db;
  }

  private async one(sql: string, values: unknown[] = []): Promise<Record<string, unknown> | null> {
    const { rows } = await this.db.query(sql, values);
    return rows[0] ?? null;
  }

  async createEmployee(input: NewEmployee): Promise<Employee> {
    const problems = employeeProblems(input);
    if (problems.length) throw new ConflictError(problems.join('; '));
    const data = normalizeEmployee(input);
    try {
      const row = await this.one(
        `insert into world_employees
           (slug, name, name_ar, role, department, language, system_prompt, provider, model, temperature, max_output_tokens, fallback_chain, monthly_budget_usd, status)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::jsonb, $13, $14)
         returning ${EMPLOYEE_COLUMNS}`,
        [
          data.slug,
          data.name,
          data.nameAr,
          data.role,
          data.department,
          data.language,
          data.systemPrompt,
          data.provider,
          data.model,
          data.temperature,
          data.maxOutputTokens,
          JSON.stringify(data.fallbackChain),
          data.monthlyBudgetUsd,
          data.status,
        ],
      );
      if (!row) throw new WorldError('employee insert returned no row');
      return toEmployee(row);
    } catch (error) {
      if (pgCode(error) === '23505') throw new ConflictError(`employee slug "${data.slug}" already exists`);
      throw error;
    }
  }

  async getEmployee(id: string): Promise<Employee | null> {
    if (!isUuid(id)) return null;
    const row = await this.one(`select ${EMPLOYEE_COLUMNS} from world_employees where id = $1`, [id]);
    return row ? toEmployee(row) : null;
  }

  async getEmployeeBySlug(slug: string): Promise<Employee | null> {
    const row = await this.one(`select ${EMPLOYEE_COLUMNS} from world_employees where slug = $1`, [slug.trim().toLowerCase()]);
    return row ? toEmployee(row) : null;
  }

  async listEmployees(): Promise<Employee[]> {
    const { rows } = await this.db.query(`select ${EMPLOYEE_COLUMNS} from world_employees order by created_at, slug`);
    return rows.map(toEmployee);
  }

  async createTask(input: NewTask): Promise<Task> {
    const title = input.title?.trim();
    const brief = input.brief?.trim();
    if (!title) throw new ConflictError('task title is required');
    if (!brief) throw new ConflictError('task brief is required');
    const retryOf = input.retryOf?.trim() || null;
    if (retryOf) {
      if (!isUuid(retryOf)) throw new NotFoundError('task to retry');
      const original = await this.one('select id from world_tasks where id = $1', [retryOf]);
      if (!original) throw new NotFoundError('task to retry');
    }
    try {
      const row = await this.one(
        `insert into world_tasks (employee_id, title, brief, input, retry_of, run_id, kind, acceptance, round)
         values ($1, $2, $3, $4::jsonb, $5, $6, $7, $8, $9) returning ${TASK_COLUMNS}`,
        [
          input.employeeId,
          title,
          brief,
          JSON.stringify(input.input ?? {}),
          retryOf,
          input.runId ?? null,
          input.kind ?? 'work',
          input.acceptance ?? null,
          Math.max(1, Math.trunc(input.round ?? 1)),
        ],
      );
      if (!row) throw new WorldError('task insert returned no row');
      return toTask(row);
    } catch (error) {
      if (pgCode(error) === '23503') throw new NotFoundError('employee');
      throw error;
    }
  }

  async getTask(id: string): Promise<Task | null> {
    if (!isUuid(id)) return null;
    const row = await this.one(`select ${TASK_COLUMNS} from world_tasks where id = $1`, [id]);
    return row ? toTask(row) : null;
  }

  async listTasks(filter: TaskFilter = {}): Promise<Task[]> {
    const where: string[] = [];
    const values: unknown[] = [];
    if (filter.employeeId) {
      values.push(filter.employeeId);
      where.push(`employee_id = $${values.length}`);
    }
    if (filter.status) {
      values.push(filter.status);
      where.push(`status = $${values.length}`);
    }
    const limit = filter.limit && filter.limit > 0 ? Math.min(filter.limit, 500) : 50;
    values.push(limit);
    const { rows } = await this.db.query(
      `select ${TASK_COLUMNS} from world_tasks ${where.length ? `where ${where.join(' and ')}` : ''} order by created_at desc, id desc limit $${values.length}`,
      values,
    );
    return rows.map(toTask);
  }

  async claimTask(id: string): Promise<Task | null> {
    if (!isUuid(id)) return null;
    const row = await this.one(
      `update world_tasks set status = 'running', started_at = now(), updated_at = now()
        where id = $1 and status = 'queued' returning ${TASK_COLUMNS}`,
      [id],
    );
    return row ? toTask(row) : null;
  }

  private async transition(id: string, next: 'succeeded' | 'failed', extra: string, values: unknown[]): Promise<Task> {
    if (!isUuid(id)) throw new NotFoundError('task');
    const row = await this.one(
      `update world_tasks set ${extra}, updated_at = now()
        where id = $1 and status = 'running' returning ${TASK_COLUMNS}`,
      [id, ...values],
    );
    if (row) return toTask(row);
    const current = await this.one('select status from world_tasks where id = $1', [id]);
    if (!current) throw new NotFoundError('task');
    throw new InvalidTransitionError(str(current.status), next);
  }

  async completeTask(id: string, result: TaskResult): Promise<Task> {
    if (typeof result.output !== 'string') throw new ConflictError('task output must be a string');
    return this.transition(
      id,
      'succeeded',
      'status = $2, output = $3, error = null, tokens_in = $4, tokens_out = $5, cost_usd = $6, finished_at = now()',
      ['succeeded', result.output, Math.max(0, Math.trunc(result.tokensIn)), Math.max(0, Math.trunc(result.tokensOut)), usd(result.costUsd)],
    );
  }

  async failTask(id: string, error: string): Promise<Task> {
    return this.transition(id, 'failed', 'status = $2, error = $3, finished_at = now()', ['failed', error.trim() || 'unknown error']);
  }

  async cancelTask(id: string, reason = 'cancelled by owner'): Promise<Task> {
    if (!isUuid(id)) throw new NotFoundError('task');
    const row = await this.one(
      `update world_tasks
          set status = 'cancelled', error = $2, cancelled_at = now(), finished_at = now(), updated_at = now()
        where id = $1 and status in ('queued', 'running') returning ${TASK_COLUMNS}`,
      [id, reason.trim() || 'cancelled by owner'],
    );
    if (row) return toTask(row);
    const current = await this.one('select status from world_tasks where id = $1', [id]);
    if (!current) throw new NotFoundError('task');
    throw new InvalidTransitionError(str(current.status), 'cancelled');
  }

  async recoverStaleRunning(cutoff: Date, reason: string): Promise<Task[]> {
    const { rows } = await this.db.query(
      `update world_tasks
          set status = 'failed', error = $2, finished_at = now(), updated_at = now()
        where status = 'running' and updated_at < $1 returning ${TASK_COLUMNS}`,
      [cutoff.toISOString(), reason.trim() || 'abandoned'],
    );
    return rows.map(toTask);
  }

  async setTaskVerdict(id: string, verdict: Verdict, reviewedBy: string | null, notes: string | null): Promise<Task> {
    const row = await this.one(
      `update world_tasks set verdict = $2, reviewed_by = $3, review_notes = $4, updated_at = now()
        where id = $1 returning ${TASK_COLUMNS}`,
      [id, verdict, reviewedBy, notes],
    );
    if (!row) throw new NotFoundError('task');
    return toTask(row);
  }

  async listRunTasks(runId: string): Promise<Task[]> {
    const { rows } = await this.db.query(
      `select ${TASK_COLUMNS} from world_tasks where run_id = $1 order by created_at, id`,
      [runId],
    );
    return rows.map(toTask);
  }

  async createRun(input: NewRun): Promise<Run> {
    const title = input.title?.trim();
    const brief = input.brief?.trim();
    if (!title) throw new ConflictError('run title is required');
    if (!brief) throw new ConflictError('run brief is required');
    const row = await this.one(
      `insert into world_runs (title, brief) values ($1, $2) returning ${RUN_COLUMNS}`,
      [title, brief],
    );
    if (!row) throw new WorldError('run insert returned no row');
    return toRun(row);
  }

  async getRun(id: string): Promise<Run | null> {
    const row = await this.one(`select ${RUN_COLUMNS} from world_runs where id = $1`, [id]);
    return row ? toRun(row) : null;
  }

  async listRuns(limit = 20): Promise<Run[]> {
    const capped = limit > 0 ? Math.min(limit, 500) : 20;
    const { rows } = await this.db.query(
      `select ${RUN_COLUMNS} from world_runs order by created_at desc, id desc limit $1`,
      [capped],
    );
    return rows.map(toRun);
  }

  async claimRun(id: string): Promise<Run | null> {
    const row = await this.one(
      `update world_runs set status = 'running', started_at = now(), updated_at = now()
        where id = $1 and status = 'queued' returning ${RUN_COLUMNS}`,
      [id],
    );
    return row ? toRun(row) : null;
  }

  async setRunPlan(id: string, plan: RunPlan): Promise<Run> {
    const row = await this.one(
      `update world_runs set plan = $2::jsonb, updated_at = now() where id = $1 returning ${RUN_COLUMNS}`,
      [id, JSON.stringify(plan)],
    );
    if (!row) throw new NotFoundError('run');
    return toRun(row);
  }

  async addRunCost(id: string, usage: RunUsage): Promise<Run> {
    const row = await this.one(
      `update world_runs set cost_usd = cost_usd + $2, tokens_in = tokens_in + $3, tokens_out = tokens_out + $4, updated_at = now()
        where id = $1 returning ${RUN_COLUMNS}`,
      [id, usd(usage.costUsd), Math.max(0, Math.trunc(usage.tokensIn)), Math.max(0, Math.trunc(usage.tokensOut))],
    );
    if (!row) throw new NotFoundError('run');
    return toRun(row);
  }

  async finishRun(id: string, result: RunResult): Promise<Run> {
    const row = await this.one(
      `update world_runs set status = 'succeeded', output = $2, verdict = $3, error = null, finished_at = now(), updated_at = now()
        where id = $1 and status = 'running' returning ${RUN_COLUMNS}`,
      [id, result.output, result.verdict],
    );
    if (row) return toRun(row);
    const current = await this.one('select status from world_runs where id = $1', [id]);
    if (!current) throw new NotFoundError('run');
    throw new InvalidTransitionError(str(current.status), 'succeeded');
  }

  async failRun(id: string, error: string): Promise<Run> {
    const row = await this.one(
      `update world_runs set status = 'failed', error = $2, verdict = 'fail', finished_at = now(), updated_at = now()
        where id = $1 and status = 'running' returning ${RUN_COLUMNS}`,
      [id, error.trim() || 'unknown error'],
    );
    if (row) return toRun(row);
    const current = await this.one('select status from world_runs where id = $1', [id]);
    if (!current) throw new NotFoundError('run');
    throw new InvalidTransitionError(str(current.status), 'failed');
  }

  async recordLlmCall(input: NewLlmCall): Promise<LlmCall> {
    if (!Number.isInteger(input.attempt) || input.attempt < 1) throw new ConflictError('attempt must be 1 or more');
    if (!isUuid(input.taskId)) throw new NotFoundError('task');
    if (!isUuid(input.employeeId)) throw new NotFoundError('employee');
    try {
      const row = await this.one(
        `insert into world_llm_calls
           (task_id, employee_id, provider, model, attempt, tokens_in, cached_tokens, tokens_out, cost_usd, latency_ms, status, error, created_at)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
         returning ${CALL_COLUMNS}`,
        [
          input.taskId,
          input.employeeId,
          input.provider,
          input.model,
          input.attempt,
          Math.max(0, Math.trunc(input.tokensIn)),
          Math.max(0, Math.trunc(input.cachedTokens)),
          Math.max(0, Math.trunc(input.tokensOut)),
          usd(input.costUsd),
          Math.max(0, Math.trunc(input.latencyMs)),
          input.status,
          input.error ?? null,
          input.createdAt ?? new Date().toISOString(),
        ],
      );
      if (!row) throw new WorldError('llm call insert returned no row');
      return toLlmCall(row);
    } catch (error) {
      if (pgCode(error) === '23503') throw new NotFoundError('task or employee');
      throw error;
    }
  }

  async listLlmCalls(taskId: string): Promise<LlmCall[]> {
    const { rows } = await this.db.query(
      `select ${CALL_COLUMNS} from world_llm_calls where task_id = $1 order by attempt, created_at`,
      [taskId],
    );
    return rows.map(toLlmCall);
  }

  async spendSince(employeeId: string, since: Date): Promise<number> {
    const row = await this.one(
      'select coalesce(sum(cost_usd), 0)::text as total from world_llm_calls where employee_id = $1 and created_at >= $2',
      [employeeId, since.toISOString()],
    );
    return usd(num(row?.total));
  }
}

/**
 * The one place a connection string becomes a repository. `pg` is a plain
 * dependency: importing this module never opens a connection, so the build,
 * the tests and every page work with no database configured.
 */
export function createPostgresRepository(connectionString: string): PostgresWorldRepository & { close(): Promise<void> } {
  if (!connectionString) throw new WorldError('a Postgres connection string is required');
  const pool = new pg.Pool({ connectionString, max: 5, idleTimeoutMillis: 30_000 });
  const repository = new PostgresWorldRepository({ query: (sql, values) => pool.query(sql, values) });
  return Object.assign(repository, { close: () => pool.end() });
}
