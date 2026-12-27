import { usd } from '../lifecycle.ts';
import { UnknownModelError } from './errors.ts';
import type { ChatUsage } from './types.ts';
import type { Provider } from '../types.ts';

/** USD per million tokens. `cachedInputPerMTok` prices the cached part of the input. */
export type ModelPrice = {
  inputPerMTok: number;
  outputPerMTok: number;
  cachedInputPerMTok?: number;
};

/** A price that applies from a date, so a scheduled change is a table edit, not a code change. */
export type PriceWindow = { from: string; price: ModelPrice };

/**
 * Checked against the providers' own pricing pages on 2026-12-27.
 *
 * `gemini-flash-latest` is Google's alias for the current Flash model, which is
 * 3.8 Flash today, so it carries that model's prices, including the increase on
 * 2027-01-01. When Google moves the alias to a different model, this entry has to
 * move with it; the price is never guessed at call time.
 *
 * Cached input is priced only where the provider publishes a cached rate. Where
 * it does not, cached tokens are charged at the full input rate, which can
 * overstate spend but never understates it.
 */
export const MODEL_PRICES: Record<Provider, Record<string, PriceWindow[]>> = {
  gemini: {
    'gemini-flash-latest': [
      { from: '2026-01-01', price: { inputPerMTok: 0.75, outputPerMTok: 3.75, cachedInputPerMTok: 0.075 } },
      { from: '2027-01-01', price: { inputPerMTok: 1.5, outputPerMTok: 7.5, cachedInputPerMTok: 0.15 } },
    ],
    'gemini-3.8-flash': [
      { from: '2026-01-01', price: { inputPerMTok: 0.75, outputPerMTok: 3.75, cachedInputPerMTok: 0.075 } },
      { from: '2027-01-01', price: { inputPerMTok: 1.5, outputPerMTok: 7.5, cachedInputPerMTok: 0.15 } },
    ],
    'gemini-3.5-flash-lite': [{ from: '2026-01-01', price: { inputPerMTok: 0.3, outputPerMTok: 2.5, cachedInputPerMTok: 0.03 } }],
  },
  openai: {
    'gpt-6-luna': [{ from: '2026-01-01', price: { inputPerMTok: 0.1, outputPerMTok: 0.5 } }],
    'gpt-6.1-terra': [{ from: '2026-01-01', price: { inputPerMTok: 1, outputPerMTok: 5 } }],
    'gpt-6.2-sol': [{ from: '2026-01-01', price: { inputPerMTok: 2, outputPerMTok: 10 } }],
    'gpt-6.3-astra': [{ from: '2026-01-01', price: { inputPerMTok: 8, outputPerMTok: 40 } }],
  },
  anthropic: {
    'claude-haiku-5-5': [{ from: '2026-01-01', price: { inputPerMTok: 0.1, outputPerMTok: 0.5 } }],
    'claude-sonnet-5-6': [{ from: '2026-01-01', price: { inputPerMTok: 2, outputPerMTok: 10 } }],
    'claude-opus-5-6': [{ from: '2026-01-01', price: { inputPerMTok: 4, outputPerMTok: 20 } }],
    'claude-fable-5-2': [{ from: '2026-01-01', price: { inputPerMTok: 8, outputPerMTok: 40 } }],
  },
};

/** The price in force at `at`, or null when the model is not in the table. */
export function priceFor(provider: Provider, model: string, at: Date = new Date()): ModelPrice | null {
  const windows = MODEL_PRICES[provider]?.[model];
  if (!windows?.length) return null;
  const when = at.toISOString().slice(0, 10);
  let found: ModelPrice | null = null;
  for (const window of windows) {
    if (window.from <= when) found = window.price;
  }
  return found;
}

export function isPriced(provider: Provider, model: string, at: Date = new Date()): boolean {
  return priceFor(provider, model, at) !== null;
}

/**
 * What one call cost, from its usage. Throws for an unpriced model rather than
 * reporting zero, because a silent zero is a budget that never runs out.
 */
export function costUsd(provider: Provider, model: string, usage: ChatUsage, at: Date = new Date()): number {
  const price = priceFor(provider, model, at);
  if (!price) throw new UnknownModelError(provider, model);
  const cached = Math.min(Math.max(0, Math.trunc(usage.cachedTokens)), Math.max(0, Math.trunc(usage.tokensIn)));
  const fresh = Math.max(0, Math.trunc(usage.tokensIn) - cached);
  const cachedRate = price.cachedInputPerMTok ?? price.inputPerMTok;
  const total =
    (fresh * price.inputPerMTok) / 1e6 +
    (cached * cachedRate) / 1e6 +
    (Math.max(0, Math.trunc(usage.tokensOut)) * price.outputPerMTok) / 1e6;
  return usd(total);
}
