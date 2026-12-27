import { ProviderError, retryableStatus, type ChatAdapter, type ChatRequest, type ChatResult } from './types.ts';

export const ANTHROPIC_BASE = 'https://api.anthropic.com/v1';
export const ANTHROPIC_VERSION = '2023-06-01';

type AnthropicResponse = {
  content?: { type?: string; text?: string }[];
  usage?: { input_tokens?: number; output_tokens?: number; cache_read_input_tokens?: number };
};

/**
 * Anthropic messages. The version header is required and pinned; the model id
 * carries the version of the model itself.
 * Docs: https://docs.anthropic.com/en/api/messages
 */
export const anthropicAdapter: ChatAdapter = async (request: ChatRequest, context): Promise<ChatResult> => {
  const body: Record<string, unknown> = {
    model: request.model,
    max_tokens: request.maxOutputTokens ?? 1024,
    messages: request.messages.filter((message) => message.role !== 'system').map((message) => ({ role: message.role, content: message.text })),
  };
  if (request.system) body.system = request.system;
  if (request.temperature !== undefined) body.temperature = request.temperature;

  const response = await context.fetch(`${ANTHROPIC_BASE}/messages`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': context.apiKey,
      'anthropic-version': ANTHROPIC_VERSION,
    },
    body: JSON.stringify(body),
    signal: context.signal,
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new ProviderError('anthropic', `anthropic returned ${response.status}`, {
      status: response.status,
      retryable: retryableStatus(response.status),
      detail: detail.slice(0, 500),
    });
  }

  const data = (await response.json()) as AnthropicResponse;
  const text = (data.content ?? []).filter((block) => block.type === 'text').map((block) => block.text ?? '').join('');
  if (!text.trim()) throw new ProviderError('anthropic', 'anthropic returned no text', { retryable: false });
  return {
    text,
    provider: 'anthropic',
    model: request.model,
    usage: {
      tokensIn: data.usage?.input_tokens ?? 0,
      cachedTokens: data.usage?.cache_read_input_tokens ?? 0,
      tokensOut: data.usage?.output_tokens ?? 0,
    },
  };
};
