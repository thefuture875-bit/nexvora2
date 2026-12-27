import type { Provider } from '../types.ts';

export type ChatRole = 'system' | 'user' | 'assistant';

export type ChatMessage = { role: ChatRole; text: string };

/** One model call, independent of vendor. Adapters translate it to their own wire format. */
export type ChatRequest = {
  model: string;
  /** Instructions that sit above the conversation (the employee's system prompt). */
  system?: string;
  messages: ChatMessage[];
  temperature?: number;
  maxOutputTokens?: number;
  signal?: AbortSignal;
};

export type ChatUsage = {
  tokensIn: number;
  /** Input tokens the provider served from its prompt cache, a subset of `tokensIn`. */
  cachedTokens: number;
  tokensOut: number;
};

export type ChatResult = {
  text: string;
  usage: ChatUsage;
  provider: Provider;
  model: string;
};

export type AdapterContext = {
  apiKey: string;
  fetch: typeof fetch;
  signal?: AbortSignal;
};

export type ChatAdapter = (request: ChatRequest, context: AdapterContext) => Promise<ChatResult>;

/** The request failed in a way that says whether trying the next model could work. */
export class ProviderError extends Error {
  readonly provider: Provider;
  readonly status: number | null;
  readonly retryable: boolean;
  readonly detail: string;

  constructor(provider: Provider, message: string, options: { status?: number | null; retryable: boolean; detail?: string } = { retryable: false }) {
    super(message);
    this.name = 'ProviderError';
    this.provider = provider;
    this.status = options.status ?? null;
    this.retryable = options.retryable;
    this.detail = options.detail ?? '';
  }
}

/**
 * 429 and 5xx are worth another model. A timeout or a dead connection is too.
 * A 4xx that is not 429 means the request or the key is wrong, so the chain
 * stops there instead of spending the whole budget proving it.
 */
export function retryableStatus(status: number): boolean {
  return status === 408 || status === 409 || status === 429 || status >= 500;
}
