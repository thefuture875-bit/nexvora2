import { ProviderError, retryableStatus, type ChatAdapter, type ChatRequest, type ChatResult } from './types.ts';

export const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta';

type GeminiResponse = {
  candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[];
  promptFeedback?: { blockReason?: string };
  usageMetadata?: { promptTokenCount?: number; cachedContentTokenCount?: number; candidatesTokenCount?: number };
};

/**
 * Gemini's generateContent endpoint, which Google's API reference still lists as
 * the way to generate content for any model id, aliases included.
 * Docs: https://ai.google.dev/api/generate-content
 */
export const geminiAdapter: ChatAdapter = async (request: ChatRequest, context): Promise<ChatResult> => {
  const url = `${GEMINI_BASE}/models/${encodeURIComponent(request.model)}:generateContent`;
  const body: Record<string, unknown> = {
    contents: request.messages.map((message) => ({ role: message.role === 'assistant' ? 'model' : 'user', parts: [{ text: message.text }] })),
  };
  if (request.system) body.systemInstruction = { parts: [{ text: request.system }] };
  const generationConfig: Record<string, unknown> = {};
  if (request.temperature !== undefined) generationConfig.temperature = request.temperature;
  if (request.maxOutputTokens !== undefined) generationConfig.maxOutputTokens = request.maxOutputTokens;
  if (Object.keys(generationConfig).length) body.generationConfig = generationConfig;

  const response = await context.fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': context.apiKey },
    body: JSON.stringify(body),
    signal: context.signal,
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new ProviderError('gemini', `gemini returned ${response.status}`, {
      status: response.status,
      retryable: retryableStatus(response.status),
      detail: detail.slice(0, 500),
    });
  }

  const data = (await response.json()) as GeminiResponse;
  const blocked = data.promptFeedback?.blockReason;
  if (blocked) throw new ProviderError('gemini', `gemini blocked the prompt: ${blocked}`, { retryable: false });
  const text = (data.candidates?.[0]?.content?.parts ?? []).map((part) => part.text ?? '').join('');
  if (!text.trim()) {
    throw new ProviderError('gemini', 'gemini returned no text', { retryable: false, detail: JSON.stringify(data).slice(0, 500) });
  }
  return {
    text,
    provider: 'gemini',
    model: request.model,
    usage: {
      tokensIn: data.usageMetadata?.promptTokenCount ?? 0,
      cachedTokens: data.usageMetadata?.cachedContentTokenCount ?? 0,
      tokensOut: data.usageMetadata?.candidatesTokenCount ?? 0,
    },
  };
};
