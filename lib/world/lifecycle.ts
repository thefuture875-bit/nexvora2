import { InvalidTransitionError, WorldError } from './errors.ts';
import {
  EMPLOYEE_STATUSES,
  LANGUAGES,
  PROVIDERS,
  type EmployeeStatus,
  type Language,
  type ModelRef,
  type NewEmployee,
  type Provider,
  type TaskStatus,
} from './types.ts';

/**
 * The only legal moves for a task. A task is claimed (queued -> running) once,
 * then finishes either way. Nothing moves backwards and nothing restarts.
 */
const TRANSITIONS: Record<TaskStatus, readonly TaskStatus[]> = {
  queued: ['running', 'cancelled'],
  running: ['succeeded', 'failed', 'cancelled'],
  succeeded: [],
  failed: [],
  cancelled: [],
};

export const DEFAULT_TEMPERATURE = 0.7;
export const DEFAULT_MAX_OUTPUT_TOKENS = 2000;
export const DEFAULT_MONTHLY_BUDGET_USD = 0;
export const MAX_BUDGET_USD = 1000;
export const MAX_OUTPUT_TOKENS = 200_000;

/** A running task untouched for this long is treated as abandoned by the serverless instance that started it. */
export const STALE_TASK_MS = 10 * 60_000;
export const STALE_TASK_REASON = 'abandoned: no progress before the run could finish';

export function canTransition(from: TaskStatus, to: TaskStatus): boolean {
  return TRANSITIONS[from]?.includes(to) ?? false;
}

export function assertTransition(from: TaskStatus, to: TaskStatus): void {
  if (!canTransition(from, to)) throw new InvalidTransitionError(from, to);
}

export function isTerminal(status: TaskStatus): boolean {
  return TRANSITIONS[status]?.length === 0;
}

/** A task may be claimed only while it is queued. */
export function isClaimable(task: { status: TaskStatus }): boolean {
  return task.status === 'queued';
}

/** A finished run that failed or was cancelled is the only kind worth running again. */
export function isRetryable(status: TaskStatus): boolean {
  return status === 'failed' || status === 'cancelled';
}

/** Round a USD amount to the six decimals the database stores. */
export function usd(value: number): number {
  if (!Number.isFinite(value) || value < 0) throw new WorldError(`invalid USD amount: ${value}`);
  return Math.round(value * 1e6) / 1e6;
}

export function remainingBudgetUsd(monthlyBudgetUsd: number, spentUsd: number): number {
  return usd(Math.max(0, monthlyBudgetUsd - spentUsd));
}

export function withinBudget(monthlyBudgetUsd: number, spentUsd: number): boolean {
  return spentUsd < monthlyBudgetUsd;
}

/** Midnight UTC on the first of the month `at` falls in, the window the budget covers. */
export function monthStart(at: Date): Date {
  return new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), 1, 0, 0, 0, 0));
}

/** Lowercase, hyphenated, no leading or trailing separators. */
export function normalizeSlug(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/g, '');
}

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function isProvider(value: unknown): value is Provider {
  return typeof value === 'string' && (PROVIDERS as readonly string[]).includes(value);
}

function isEmployeeStatus(value: unknown): value is EmployeeStatus {
  return typeof value === 'string' && (EMPLOYEE_STATUSES as readonly string[]).includes(value);
}

function isLanguage(value: unknown): value is Language {
  return typeof value === 'string' && (LANGUAGES as readonly string[]).includes(value);
}

/** Arabic script, the range every Arabic letter falls in. */
const ARABIC = /[\u0600-\u06FF]/;

function textProblem(label: string, value: unknown, max: number): string | null {
  if (typeof value !== 'string') return `${label} must be a string`;
  const trimmed = value.trim();
  if (!trimmed) return `${label} is required`;
  if (trimmed.length > max) return `${label} must be at most ${max} characters`;
  return null;
}

/**
 * Every reason a new employee is not acceptable, in one pass. Empty means valid.
 * Pure: the in-memory and Postgres repositories both run it before writing, and
 * the seed is checked against it by the tests.
 */
export function employeeProblems(input: NewEmployee): string[] {
  const problems: string[] = [];
  const slug = normalizeSlug(input.slug ?? '');
  if (!slug) problems.push('slug is required');
  else if (!SLUG.test(slug)) problems.push('slug must be lowercase letters, digits and single hyphens');
  for (const [label, value, max] of [
    ['name', input.name, 80],
    ['nameAr', input.nameAr, 80],
    ['role', input.role, 120],
    ['department', input.department, 80],
    ['systemPrompt', input.systemPrompt, 20_000],
    ['model', input.model, 80],
  ] as const) {
    const problem = textProblem(label, value, max);
    if (problem) problems.push(problem);
  }
  if (!isProvider(input.provider)) problems.push(`provider must be one of ${PROVIDERS.join(', ')}`);
  if (!isLanguage(input.language)) problems.push(`language must be one of ${LANGUAGES.join(', ')}`);
  if (typeof input.nameAr === 'string' && input.nameAr.trim() && !ARABIC.test(input.nameAr)) {
    problems.push('nameAr must be written in Arabic script');
  }
  if (input.status !== undefined && !isEmployeeStatus(input.status)) {
    problems.push(`status must be one of ${EMPLOYEE_STATUSES.join(', ')}`);
  }
  const temperature = input.temperature ?? DEFAULT_TEMPERATURE;
  if (!Number.isFinite(temperature) || temperature < 0 || temperature > 2) {
    problems.push('temperature must be between 0 and 2');
  }
  const maxOutputTokens = input.maxOutputTokens ?? DEFAULT_MAX_OUTPUT_TOKENS;
  if (!Number.isInteger(maxOutputTokens) || maxOutputTokens < 1 || maxOutputTokens > MAX_OUTPUT_TOKENS) {
    problems.push(`maxOutputTokens must be a whole number between 1 and ${MAX_OUTPUT_TOKENS}`);
  }
  const budget = input.monthlyBudgetUsd ?? DEFAULT_MONTHLY_BUDGET_USD;
  if (!Number.isFinite(budget) || budget < 0 || budget > MAX_BUDGET_USD) {
    problems.push(`monthlyBudgetUsd must be between 0 and ${MAX_BUDGET_USD}`);
  }
  for (const [index, ref] of (input.fallbackChain ?? []).entries()) {
    if (!isProvider(ref?.provider)) problems.push(`fallbackChain[${index}].provider must be one of ${PROVIDERS.join(', ')}`);
    const problem = textProblem(`fallbackChain[${index}].model`, ref?.model, 80);
    if (problem) problems.push(problem);
  }
  return problems;
}

/** Fill the defaults so callers get one complete, normalised employee shape. */
export function normalizeEmployee(input: NewEmployee): Omit<NewEmployee, 'temperature' | 'maxOutputTokens' | 'fallbackChain' | 'monthlyBudgetUsd' | 'status'> & {
  temperature: number;
  maxOutputTokens: number;
  fallbackChain: ModelRef[];
  monthlyBudgetUsd: number;
  status: EmployeeStatus;
} {
  return {
    ...input,
    slug: normalizeSlug(input.slug),
    name: input.name.trim(),
    nameAr: input.nameAr.trim(),
    role: input.role.trim(),
    department: input.department.trim(),
    language: input.language ?? 'en',
    systemPrompt: input.systemPrompt.trim(),
    model: input.model.trim(),
    temperature: input.temperature ?? DEFAULT_TEMPERATURE,
    maxOutputTokens: input.maxOutputTokens ?? DEFAULT_MAX_OUTPUT_TOKENS,
    fallbackChain: (input.fallbackChain ?? []).map((ref) => ({ provider: ref.provider, model: ref.model.trim() })),
    monthlyBudgetUsd: usd(input.monthlyBudgetUsd ?? DEFAULT_MONTHLY_BUDGET_USD),
    status: input.status ?? 'active',
  };
}
