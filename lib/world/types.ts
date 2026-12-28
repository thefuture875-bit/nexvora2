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
};

export type NewTask = {
  employeeId: string;
  title: string;
  brief: string;
  input?: Record<string, unknown>;
  /** Set when this task is a retry of an earlier one. */
  retryOf?: string | null;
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
