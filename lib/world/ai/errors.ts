import { WorldError } from '../errors.ts';

/** The employee's monthly ceiling is already spent, so nothing may be called. */
export class BudgetExhaustedError extends WorldError {
  readonly employeeId: string;
  readonly spentUsd: number;
  readonly budgetUsd: number;

  constructor(employeeId: string, spentUsd: number, budgetUsd: number) {
    super(`monthly budget exhausted for employee ${employeeId}: spent ${spentUsd.toFixed(4)} of ${budgetUsd.toFixed(2)} USD`);
    this.name = 'BudgetExhaustedError';
    this.employeeId = employeeId;
    this.spentUsd = spentUsd;
    this.budgetUsd = budgetUsd;
  }
}

/** A model with no price cannot be budgeted, so it is refused before any call. */
export class UnknownModelError extends WorldError {
  constructor(provider: string, model: string) {
    super(`no price is recorded for ${provider}/${model}; add it to lib/world/ai/pricing.ts before using it`);
    this.name = 'UnknownModelError';
  }
}

/** No API key is configured for a provider in the chain. */
export class MissingApiKeyError extends WorldError {
  constructor(provider: string, envName: string) {
    super(`no API key for ${provider}: set ${envName}`);
    this.name = 'MissingApiKeyError';
  }
}

/** Every model in the chain failed, or was skipped, and none produced an answer. */
export class AllProvidersFailedError extends WorldError {
  readonly attempts: string[];

  constructor(attempts: string[]) {
    super(`every model in the fallback chain failed: ${attempts.join(' | ')}`);
    this.name = 'AllProvidersFailedError';
    this.attempts = attempts;
  }
}
