import type { Provider } from '../types.ts';
import { anthropicAdapter } from './anthropic.ts';
import { geminiAdapter } from './gemini.ts';
import { openAiAdapter } from './openai.ts';
import type { ChatAdapter } from './types.ts';

/** One adapter per provider. Adding a provider means adding an adapter and a line here. */
export const ADAPTERS: Record<Provider, ChatAdapter> = {
  gemini: geminiAdapter,
  openai: openAiAdapter,
  anthropic: anthropicAdapter,
};

/** The environment variables that carry each provider's key. Gemini accepts either name. */
export const API_KEY_ENV: Record<Provider, string[]> = {
  gemini: ['GEMINI_API_KEY', 'GOOGLE_API_KEY'],
  openai: ['OPENAI_API_KEY'],
  anthropic: ['ANTHROPIC_API_KEY'],
};

export function apiKeyFor(provider: Provider, env: Record<string, string | undefined> = process.env): string | null {
  for (const name of API_KEY_ENV[provider]) {
    const value = env[name]?.trim();
    if (value) return value;
  }
  return null;
}
