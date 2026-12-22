import Anthropic from '@anthropic-ai/sdk';
import { env } from '../../../config/env.js';

export const name = 'anthropic';

let client = null;

const getClient = () => {
  if (!client) {
    if (!env.ANTHROPIC_API_KEY) throw Object.assign(new Error('ANTHROPIC_API_KEY is not set'), { status: 401 });
    // Retries are handled by services/ai/index.js so they are uniform across providers.
    client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, maxRetries: 0, timeout: env.AI_REQUEST_TIMEOUT_MS });
  }
  return client;
};

export const modelFor = (tier) => (tier === 'fast' ? env.ANTHROPIC_MODEL_FAST : env.ANTHROPIC_MODEL_SMART);

export async function complete({ system, prompt, model, maxTokens = 4096, signal }) {
  const message = await getClient().messages.create(
    {
      model,
      max_tokens: maxTokens,
      system,
      messages: [{ role: 'user', content: prompt }],
    },
    { signal, timeout: env.AI_REQUEST_TIMEOUT_MS, maxRetries: 0 },
  );
  if (message.stop_reason === 'refusal') {
    throw Object.assign(new Error('The model declined to process this content'), { status: 400 });
  }
  return (message.content || [])
    .filter((block) => block.type === 'text')
    .map((block) => block.text)
    .join('');
}
