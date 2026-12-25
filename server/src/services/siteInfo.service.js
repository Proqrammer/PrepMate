/**
 * R3-B: public facts about this installation for the Privacy Policy / Terms pages and the auth pages:
 * who runs it, where data is stored, which engine processes materials, and how emails are delivered.
 * No secrets (no keys, hosts or addresses other than the operator's public contact).
 */
import { env } from '../config/env.js';
import { LEGAL_LAST_UPDATED, LEGAL_VERSION, MINIMUM_AGE } from '../config/legal.js';
import { answerAiOn } from './answerAi/index.js';
import { mailDelivery } from './mail/index.js';

const EXTERNAL_PROVIDERS = Object.freeze({
  anthropic: { name: 'Anthropic (Claude)', location: 'USA' },
  openai: { name: 'OpenAI (ChatGPT)', location: 'USA' },
  gemini: { name: 'Google (Gemini)', location: 'USA' },
});

/** Local Ollama (R3-C) runs on the operator's own machine; it is active in hybrid or full ollama mode. */
const ollamaEnabled = () => env.AI_MODE === 'hybrid' || env.AI_PROVIDER === 'ollama';

export function getSiteInfo() {
  const external = EXTERNAL_PROVIDERS[env.AI_PROVIDER] ?? null;
  const answers = answerAiOn() ? EXTERNAL_PROVIDERS[env.ANSWER_AI] : null;
  return {
    operator: { name: env.OPERATOR_NAME, email: env.OPERATOR_EMAIL },
    dataLocation: env.DATA_LOCATION,
    ai: {
      provider: env.AI_PROVIDER,
      external: Boolean(external),
      externalName: external?.name ?? null,
      externalLocation: external?.location ?? null,
      ollama: ollamaEnabled(),
      // The company that answers in the chat and grades open answers (ANSWER_AI) for this visitor, or null.
      answers: answers && { ...answers, freePlan: env.ANSWER_AI_PLAN === 'free' },
    },
    mailDelivery: mailDelivery(),
    legal: { version: LEGAL_VERSION, lastUpdated: LEGAL_LAST_UPDATED, minimumAge: MINIMUM_AGE },
  };
}
