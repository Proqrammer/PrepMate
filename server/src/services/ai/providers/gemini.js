import { GoogleGenAI } from '@google/genai';
import { env } from '../../../config/env.js';

export const name = 'gemini';

let client = null;

const getClient = () => {
  if (!client) {
    if (!env.GEMINI_API_KEY) throw Object.assign(new Error('GEMINI_API_KEY is not set'), { status: 401 });
    // No retryOptions: the SDK then makes a single attempt and services/ai/index.js retries.
    client = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY, httpOptions: { timeout: env.AI_REQUEST_TIMEOUT_MS } });
  }
  return client;
};

export const modelFor = (tier) => (tier === 'fast' ? env.GEMINI_MODEL_FAST : env.GEMINI_MODEL_SMART);

const toGeminiSchema = (node) => {
  if (!node || typeof node !== 'object') return node;
  const copy = { ...node };
  if (Array.isArray(copy.type)) {
    const nullable = copy.type.includes('null');
    const primary = copy.type.find((t) => t !== 'null') || 'string';
    copy.type = primary.toUpperCase();
    if (nullable) copy.nullable = true;
  } else if (typeof copy.type === 'string') {
    copy.type = copy.type.toUpperCase();
  }
  if (copy.properties && typeof copy.properties === 'object') {
    copy.properties = Object.fromEntries(Object.entries(copy.properties).map(([k, v]) => [k, toGeminiSchema(v)]));
  }
  if (copy.items) copy.items = toGeminiSchema(copy.items);
  return copy;
};

export async function complete({ system, prompt, model, maxTokens = 4096, schema, signal }) {
  const thinks = /^gemini-([3-9]|\d\d)/.test(model);
  const config = {
    systemInstruction: system,
    responseMimeType: 'application/json',
    // Gemini 3 and later: the default temperature, and little thinking so that the answer comes sooner.
    ...(thinks ? { thinkingConfig: { thinkingLevel: 'LOW' } } : { temperature: 0.2 }),
    // Thinking models count thinking tokens against this budget; leave headroom.
    maxOutputTokens: Math.min(32000, Math.max(4096, maxTokens * 2)),
    abortSignal: signal,
  };
  if (schema) config.responseSchema = toGeminiSchema(schema);
  const response = await getClient().models.generateContent({
    model,
    contents: prompt,
    config,
  });
  const finishReason = response.candidates?.[0]?.finishReason;
  if (finishReason === 'SAFETY' || finishReason === 'PROHIBITED_CONTENT' || finishReason === 'BLOCKLIST') {
    throw Object.assign(new Error(`Gemini blocked output (${finishReason})`), { status: 400 });
  }
  return response.text ?? '';
}
