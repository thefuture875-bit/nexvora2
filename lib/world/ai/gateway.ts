import { monthStart, usd, withinBudget } from '../lifecycle.ts';
import type { WorldRepository } from '../repository.ts';
import type { Employee, ModelRef, Provider, Task } from '../types.ts';
import { AllProvidersFailedError, BudgetExhaustedError, UnknownModelError } from './errors.ts';
import { ADAPTERS, API_KEY_ENV, apiKeyFor } from './registry.ts';
import { costUsd, isPriced } from './pricing.ts';
import { ProviderError, type ChatRequest, type ChatUsage } from './types.ts';

/** The models to try, in order: the employee's own model, then its fallbacks. */
export function modelChain(employee: Pick<Employee, 'provider' | 'model' | 'fallbackChain'>): ModelRef[] {
  return [{ provider: employee.provider, model: employee.model }, ...employee.fallbackChain];
}

export type AttemptRecord = {
  attempt: number;
  provider: Provider;
  model: string;
  status: 'ok' | 'error';
  latencyMs: number;
  costUsd: number;
  error: string | null;
};

export type GatewayOutcome = {
  text: string;
  usage: ChatUsage;
  provider: Provider;
  model: string;
  /** Every attempt in order, including the ones that failed, as they were recorded. */
  attempts: AttemptRecord[];
  /** Spend across all attempts. Failed attempts usually cost nothing, but they are counted. */
  totalCostUsd: number;
};

export type GatewayDeps = {
  repository: WorldRepository;
  fetch: typeof fetch;
  env?: Record<string, string | undefined>;
  now?: () => Date;
  /** How long one attempt may take before it is abandoned and the next model is tried. */
  timeoutMs?: number;
  /** How long to wait before trying the same model again after a 429. */
  rateLimitPauseMs?: number;
  /**
   * How many times a model is tried again on a retryable *status* (429, 5xx)
   * before the chain moves on. Off by default: the extra call costs money and
   * the caller decides whether it is worth it. A timeout is never retried on the
   * same model, because waiting twice is worse than falling through.
   */
  retries?: number;
};

export type GatewayInput = {
  employee: Employee;
  task: Task;
  request: Omit<ChatRequest, 'model'>;
};

export const DEFAULT_TIMEOUT_MS = 45_000;

type Attempt = { signal: AbortSignal; done: () => void };

/** A timeout we can cancel, unlike AbortSignal.timeout which leaves its timer behind. */
function attemptSignal(timeoutMs: number, parent?: AbortSignal): Attempt {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error(`timed out after ${timeoutMs}ms`)), timeoutMs);
  const relay = () => controller.abort(parent?.reason);
  if (parent) {
    if (parent.aborted) relay();
    else parent.addEventListener('abort', relay, { once: true });
  }
  return {
    signal: controller.signal,
    done: () => {
      clearTimeout(timer);
      parent?.removeEventListener('abort', relay);
    },
  };
}

function asProviderError(provider: Provider, error: unknown, attempt: Attempt, timeoutMs: number, parent?: AbortSignal): ProviderError {
  if (error instanceof ProviderError) return error;
  // The caller giving up is not the provider's fault and not worth another model.
  if (parent?.aborted) return new ProviderError(provider, 'cancelled by the caller', { retryable: false });
  if (attempt.signal.aborted) return new ProviderError(provider, `timed out after ${timeoutMs}ms`, { retryable: true });
  const message = error instanceof Error ? error.message : String(error);
  // A dead connection or a DNS failure is worth another model; a broken response is not.
  const network = error instanceof TypeError || /fetch failed|ECONN|ENOTFOUND|socket hang up/i.test(message);
  return new ProviderError(provider, `${provider} call failed: ${message}`, { retryable: network });
}

/**
 * Call the employee's model, falling back down its chain on a 429, a 5xx, a
 * timeout or a dead connection. Every attempt is written to `world_llm_calls`
 * before the next one starts, so the record survives a crash mid-chain.
 *
 * Refusals that cannot be fixed by trying another model stop immediately: an
 * unpriced model, an exhausted budget, or a 4xx that is not 429.
 */
export async function callModel(input: GatewayInput, deps: GatewayDeps): Promise<GatewayOutcome> {
  const now = deps.now ?? (() => new Date());
  const timeoutMs = deps.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const at = now();
  const chain = modelChain(input.employee);

  // A model with no price cannot be budgeted, so the whole chain is refused
  // before a single token is spent rather than discovering it afterwards.
  for (const ref of chain) {
    if (!isPriced(ref.provider, ref.model, at)) throw new UnknownModelError(ref.provider, ref.model);
  }

  const spent = await deps.repository.spendSince(input.employee.id, monthStart(at));
  if (!withinBudget(input.employee.monthlyBudgetUsd, spent)) {
    throw new BudgetExhaustedError(input.employee.id, spent, input.employee.monthlyBudgetUsd);
  }

  const retries = Math.max(0, Math.trunc(deps.retries ?? 0));
  const rateLimitPauseMs = Math.max(0, deps.rateLimitPauseMs ?? 3_000);
  const attempts: AttemptRecord[] = [];
  const failures: string[] = [];

  const record = async (entry: Omit<AttemptRecord, 'costUsd' | 'latencyMs'> & { latencyMs: number; costUsd: number; usage?: ChatUsage }) => {
    await deps.repository.recordLlmCall({
      taskId: input.task.id,
      employeeId: input.employee.id,
      provider: entry.provider,
      model: entry.model,
      attempt: entry.attempt,
      tokensIn: entry.usage?.tokensIn ?? 0,
      cachedTokens: entry.usage?.cachedTokens ?? 0,
      tokensOut: entry.usage?.tokensOut ?? 0,
      costUsd: entry.costUsd,
      latencyMs: entry.latencyMs,
      status: entry.status,
      error: entry.error,
      createdAt: now().toISOString(),
    });
    attempts.push({
      attempt: entry.attempt,
      provider: entry.provider,
      model: entry.model,
      status: entry.status,
      latencyMs: entry.latencyMs,
      costUsd: entry.costUsd,
      error: entry.error,
    });
  };

  // The attempt number counts every call made, across models and retries, so the
  // record reads in the order it happened.
  let attempt = 0;
  for (const ref of chain) {
    const apiKey = apiKeyFor(ref.provider, deps.env);
    if (!apiKey) {
      attempt += 1;
      const error = `no API key for ${ref.provider}: set ${API_KEY_ENV[ref.provider][0]}`;
      await record({ attempt, provider: ref.provider, model: ref.model, status: 'error', latencyMs: 0, costUsd: 0, error });
      failures.push(`${ref.provider}/${ref.model}: ${error}`);
      continue;
    }

    for (let tries = 0; ; tries += 1) {
    attempt += 1;
    const timeout = attemptSignal(timeoutMs, input.request.signal);
    const started = Date.now();
    try {
      const result = await ADAPTERS[ref.provider](
        { ...input.request, model: ref.model, signal: timeout.signal },
        { apiKey, fetch: deps.fetch, signal: timeout.signal },
      );
      const latencyMs = Date.now() - started;
      const cost = costUsd(ref.provider, ref.model, result.usage, at);
      await record({ attempt, provider: ref.provider, model: ref.model, status: 'ok', latencyMs, costUsd: cost, error: null, usage: result.usage });
      return {
        text: result.text,
        usage: result.usage,
        provider: ref.provider,
        model: ref.model,
        attempts,
        totalCostUsd: usd(attempts.reduce((sum, entry) => sum + entry.costUsd, 0)),
      };
    } catch (error) {
      const latencyMs = Date.now() - started;
      const providerError = asProviderError(ref.provider, error, timeout, timeoutMs, input.request.signal);
      await record({ attempt, provider: ref.provider, model: ref.model, status: 'error', latencyMs, costUsd: 0, error: providerError.message });
      failures.push(`${ref.provider}/${ref.model}: ${providerError.message}`);
      if (!providerError.retryable) throw providerError;
      // A refused status came back fast, so one more try on the same model is
      // cheap; a timeout already cost the whole window, so fall through instead.
      const refused = providerError.status !== null && providerError.status !== undefined;
      if (!refused || tries >= retries) break;
      // A 429 is the account's own rate limit, not the model's health: the next
      // model in the chain shares the same key and answers 429 too. Waiting is
      // the only thing that helps, so wait before trying again.
      if (providerError.status === 429 && rateLimitPauseMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, rateLimitPauseMs));
      }
    } finally {
      timeout.done();
    }
    }
  }

  throw new AllProvidersFailedError(failures);
}
