import OpenAI from 'openai';
import { env } from '../../../config/env.js';

export const name = 'openai';

let client = null;

const getClient = () => {
  if (!client) {
    if (!env.OPENAI_API_KEY) throw Object.assign(new Error('OPENAI_API_KEY is not set'), { status: 401 });
    client = new OpenAI({ apiKey: env.OPENAI_API_KEY, maxRetries: 0, timeout: env.AI_REQUEST_TIMEOUT_MS });
  }
  return client;
};

export const modelFor = (tier) => (tier === 'fast' ? env.OPENAI_MODEL_FAST : env.OPENAI_MODEL_SMART);

// Reasoning models spend part of max_completion_tokens on hidden reasoning; leave headroom so the
// visible JSON is not cut off.
const REASONING_HEADROOM = 2;
const MAX_COMPLETION_TOKENS = 32000;

export async function complete({ task, system, prompt, model, maxTokens = 4096, schema, signal }) {
  const responseFormat = schema
    ? { type: 'json_schema', json_schema: { name: String(task || 'response').replace(/[^a-zA-Z0-9_-]/g, '_'), strict: false, schema } }
    : { type: 'json_object' };
  const completion = await getClient().chat.completions.create(
    {
      model,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: prompt },
      ],
      response_format: responseFormat,
      max_completion_tokens: Math.min(MAX_COMPLETION_TOKENS, maxTokens * REASONING_HEADROOM),
    },
    { signal, timeout: env.AI_REQUEST_TIMEOUT_MS, maxRetries: 0 },
  );
  const choice = completion.choices?.[0];
  if (choice?.message?.refusal) {
    throw Object.assign(new Error('The model declined to process this content'), { status: 400 });
  }
  return choice?.message?.content ?? '';
}
