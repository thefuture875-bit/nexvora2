/**
 * NEXVORA AI WORLD: the domain types the rest of the system codes against.
 *
 * Timestamps are ISO 8601 strings, not Date objects, so a record survives a
 * round trip through JSON, the in-memory repository and Postgres unchanged.
 * Money is USD as a number rounded to six decimals (see `usd()` in lifecycle).
 */

export const PROVIDERS = ['openai', 'anthropic', 'gemini'] as const;
export type Provider = (typeof PROVIDERS)[number];

export const TASK_STATUSES = ['queued', 'running', 'succeeded', 'failed', 'cancelled'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const EMPLOYEE_STATUSES = ['active', 'paused', 'archived'] as const;
export type EmployeeStatus = (typeof EMPLOYEE_STATUSES)[number];

export const CALL_STATUSES = ['ok', 'error'] as const;
export type CallStatus = (typeof CALL_STATUSES)[number];

/**
 * What part of a piece of work a task is. A run is one owner brief: the plan,
 * the work steps, the review of each step, a revision when a review fails, a
 * consultation of a colleague mid-step, and the report at the end.
 */
export const TASK_KINDS = ['work', 'plan', 'review', 'revision', 'consult', 'report'] as const;
export type TaskKind = (typeof TASK_KINDS)[number];

/** What a reviewer decided about a task, or what a run came to overall. */
export const VERDICTS = ['pass', 'fail', 'unverified'] as const;
export type Verdict = (typeof VERDICTS)[number];

/** The language an employee works in; its system prompt is written in it. */
export const LANGUAGES = ['ar', 'en'] as const;
export type Language = (typeof LANGUAGES)[number];

/** One model in an employee's fallback chain. */
export type ModelRef = { provider: Provider; model: string };

export type Employee = {
  id: string;
  slug: string;
  /** English name. */
  name: string;
  /** Arabic name. */
  nameAr: string;
  /** Job title, for example "Chief Executive Officer". */
  role: string;
  /** The part of the company the employee belongs to, for example "Technology". */
  department: string;
  /** The language the employee works in. */
  language: Language;
  systemPrompt: string;
  provider: Provider;
  model: string;
  temperature: number;
  maxOutputTokens: number;
  fallbackChain: ModelRef[];
  monthlyBudgetUsd: number;
  status: EmployeeStatus;
  createdAt: string;
  updatedAt: string;
};

/** What a caller supplies to create an employee; defaults fill the rest. */
export type NewEmployee = {
  slug: string;
  name: string;
  nameAr: string;
  role: string;
  department: string;
  language: Language;
  systemPrompt: string;
  provider: Provider;
  model: string;
  temperature?: number;
  maxOutputTokens?: number;
  fallbackChain?: ModelRef[];
  monthlyBudgetUsd?: number;
  status?: EmployeeStatus;
};

export type Task = {
  id: string;
  employeeId: string;
  title: string;
  brief: string;
  status: TaskStatus;
  /** Structured input handed to the employee (for example the variables a prompt template needs). */
  input: Record<string, unknown>;
  output: string | null;
  error: string | null;
  tokensIn: number;
  tokensOut: number;
  costUsd: number;
  createdAt: string;
  updatedAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  /** The task this one retries, when the owner asked for another run. */
  retryOf: string | null;
  cancelledAt: string | null;
  /** The run this task is part of, or null for a task created on its own. */
  runId: string | null;
  /** Which part of the work this is. */
  kind: TaskKind;
  /** What "done" means for this task, written down before it runs. */
  acceptance: string | null;
  /** The employee who checked this task, if anyone did. */
  reviewedBy: string | null;
  /** The reviewer's decision. Null means nobody checked it. */
  verdict: Verdict | null;
  /** What the reviewer said, in their own words, so a revision can carry it. */
  reviewNotes: string | null;
  /** 1 for the first attempt at a step, 2 after a failed review. */
  round: number;
};

export type NewTask = {
  employeeId: string;
  title: string;
  brief: string;
  input?: Record<string, unknown>;
  /** Set when this task is a retry of an earlier one. */
  retryOf?: string | null;
  runId?: string | null;
  kind?: TaskKind;
  acceptance?: string | null;
  round?: number;
};

/** One step of a plan: who does it, what they do, and what finished means. */
export type PlanStep = {
  /** The employee's slug, checked against the roster before anything runs. */
  employee: string;
  title: string;
  instruction: string;
  acceptance: string;
};

/**
 * The plan a run follows. `source` says whether the director wrote it or the
 * pipeline fell back to a single step because the reply could not be read: a
 * fallback is honest, but it is not a plan, and the report says so.
 */
export type RunPlan = {
  goal: string;
  source: 'model' | 'fallback';
  steps: PlanStep[];
};

/** One owner brief, from intake to report. */
export type Run = {
  id: string;
  title: string;
  brief: string;
  status: TaskStatus;
  plan: RunPlan | null;
  output: string | null;
  error: string | null;
  /** pass: every step was checked and held. unverified: something was not checked. fail: a step did not finish. */
  verdict: Verdict | null;
  tokensIn: number;
  tokensOut: number;
  costUsd: number;
  createdAt: string;
  updatedAt: string;
  startedAt: string | null;
  finishedAt: string | null;
};

export type NewRun = {
  title: string;
  brief: string;
};

/** What a finished run writes back. */
export type RunResult = {
  output: string;
  verdict: Verdict;
};

export type RunUsage = {
  costUsd: number;
  tokensIn: number;
  tokensOut: number;
};

/** What a finished run writes back onto its task. */
export type TaskResult = {
  output: string;
  tokensIn: number;
  tokensOut: number;
  costUsd: number;
};

export type LlmCall = {
  id: string;
  taskId: string;
  employeeId: string;
  provider: Provider;
  model: string;
  /** 1 for the first model tried, 2 for the first fallback, and so on. */
  attempt: number;
  tokensIn: number;
  /** Input tokens the provider served from its prompt cache. */
  cachedTokens: number;
  tokensOut: number;
  costUsd: number;
  latencyMs: number;
  status: CallStatus;
  error: string | null;
  createdAt: string;
};

export type NewLlmCall = Omit<LlmCall, 'id' | 'createdAt'> & { createdAt?: string };

export type TaskFilter = {
  employeeId?: string;
  status?: TaskStatus;
  limit?: number;
};
