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

export async function complete({ system, prompt, model, maxTokens = 4096, signal }) {
  const response = await getClient().models.generateContent({
    model,
    contents: prompt,
    config: {
      systemInstruction: system,
      responseMimeType: 'application/json',
      // Thinking models count thinking tokens against this budget; leave headroom.
      maxOutputTokens: Math.min(32000, maxTokens * 2),
      abortSignal: signal,
    },
  });
  return response.text ?? '';
}
