import { ProviderError, retryableStatus, type ChatAdapter, type ChatRequest, type ChatResult } from './types.ts';

export const OPENAI_BASE = 'https://api.openai.com/v1';

type OpenAiResponse = {
  choices?: { message?: { content?: string | null } }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number; prompt_tokens_details?: { cached_tokens?: number } };
};

/**
 * OpenAI chat completions. `max_completion_tokens` is the current name for the
 * output limit; `max_tokens` is rejected by the newer models.
 * Docs: https://platform.openai.com/docs/api-reference/chat/create
 */
export const openAiAdapter: ChatAdapter = async (request: ChatRequest, context): Promise<ChatResult> => {
  const messages = [
    ...(request.system ? [{ role: 'system', content: request.system }] : []),
    ...request.messages.map((message) => ({ role: message.role, content: message.text })),
  ];
  const body: Record<string, unknown> = { model: request.model, messages };
  if (request.temperature !== undefined) body.temperature = request.temperature;
  if (request.maxOutputTokens !== undefined) body.max_completion_tokens = request.maxOutputTokens;

  const response = await context.fetch(`${OPENAI_BASE}/chat/completions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${context.apiKey}` },
    body: JSON.stringify(body),
    signal: context.signal,
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new ProviderError('openai', `openai returned ${response.status}`, {
      status: response.status,
      retryable: retryableStatus(response.status),
      detail: detail.slice(0, 500),
    });
  }

  const data = (await response.json()) as OpenAiResponse;
  const text = data.choices?.[0]?.message?.content ?? '';
  if (!text.trim()) throw new ProviderError('openai', 'openai returned no text', { retryable: false });
  return {
    text,
    provider: 'openai',
    model: request.model,
    usage: {
      tokensIn: data.usage?.prompt_tokens ?? 0,
      cachedTokens: data.usage?.prompt_tokens_details?.cached_tokens ?? 0,
      tokensOut: data.usage?.completion_tokens ?? 0,
    },
  };
};
