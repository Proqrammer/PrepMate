import { env } from '../../config/env.js';
import { baseUrl, normalizeModelName, probe, queueState } from '../ai/providers/ollama.js';

/**
 * R3-C: is the optional free local AI (Ollama) usable right now?
 * Modes: `local` (default, Ollama never used for content), `hybrid` (AI_MODE=hybrid: local engine +
 * Ollama enhancements), `ollama` (AI_PROVIDER=ollama: all generation by the local model).
 */

export const localAiMode = () => (env.AI_PROVIDER === 'ollama' ? 'ollama' : env.AI_MODE === 'hybrid' ? 'hybrid' : 'local');
/** Ollama is used for something (grading at least). */
export const isLocalAiEnabled = () => localAiMode() !== 'local';
/** Background translation / simple explanations after the local engine (hybrid only). */
export const isEnhancementEnabled = () => localAiMode() === 'hybrid';
export const isLocalAiGradingEnabled = () => isLocalAiEnabled() && env.OLLAMA_GRADING;

/**
 * Suggested models for a laptop with 16 GB RAM and no GPU (defaults, not a guarantee: check
 * https://ollama.com/library for current names). Sizes are the 4-bit downloads.
 */
export const RECOMMENDED_MODELS = Object.freeze([
  {
    name: 'gemma3:4b',
    label: 'Gemma 3 · 4B (Google)',
    downloadGb: 3.3,
    ramGb: 6,
    speed: 'medium',
    note: 'Default. Good in many languages (Azerbaijani, Turkish, Lithuanian, Russian). Best balance on a 16 GB laptop.',
    recommended: true,
  },
  {
    name: 'qwen2.5:7b',
    label: 'Qwen 2.5 · 7B (Alibaba)',
    downloadGb: 4.7,
    ramGb: 8,
    speed: 'slow',
    note: 'Often better translations and grading, about twice as slow on a CPU. Close other heavy apps.',
  },
  {
    name: 'llama3.2:3b',
    label: 'Llama 3.2 · 3B (Meta)',
    downloadGb: 2.0,
    ramGb: 4,
    speed: 'fast',
    note: 'Fastest and smallest; weaker in Azerbaijani. Fine for simple explanations and grading in English.',
  },
]);

const isLoopbackUrl = (url) => {
  try {
    const host = new URL(url).hostname.replace(/^\[|\]$/g, '');
    return ['127.0.0.1', 'localhost', '::1'].includes(host) || host.endsWith('.localhost');
  } catch {
    return false;
  }
};

/** OLLAMA_URL without credentials (http://user:pass@host): this text is shown to students. */
const displayUrl = () => {
  try {
    const url = new URL(baseUrl());
    url.username = '';
    url.password = '';
    return url.toString().replace(/\/+$/, '');
  } catch {
    return '';
  }
};

let cache = null; // { at, value }
let inFlight = null;
let cacheEpoch = 0;

/** Forget the cached health (after a failed call, or when the student presses "Check again"). */
export const invalidateLocalAiStatus = () => {
  cacheEpoch += 1;
  cache = null;
  inFlight = null;
};

/**
 * With AI_MODE=local (default) nothing is contacted at all: the state is 'off'.
 * @param {{ force?: boolean, timeoutMs?: number }} options
 * @returns {Promise<{ mode, enabled, enhancement, grading, state: 'off'|'not_reachable'|'model_missing'|'ready',
 *   ready, url, local, reachable, version, models, configured: { smart, fast }, missing: string[], error, checkedAt, queue, recommended }>}
 */
export async function getLocalAiStatus({ force = false, timeoutMs = 3000 } = {}) {
  const fresh = cache && Date.now() - cache.at < env.OLLAMA_HEALTH_CACHE_MS;
  if (!force && fresh) return { ...cache.value, queue: queueState() };
  const epoch = cacheEpoch;
  const enabled = isLocalAiEnabled();
  if (enabled) {
    inFlight ??= probe({ timeoutMs }).finally(() => {
      inFlight = null;
    });
  }
  const health = enabled ? await inFlight : { reachable: false, version: null, models: [], error: null };
  const configured = { smart: env.OLLAMA_MODEL_SMART, fast: env.OLLAMA_MODEL_FAST };
  const installed = new Set(health.models.map((m) => normalizeModelName(m.name)));
  const missing = enabled ? [...new Set([configured.smart, configured.fast])].filter((m) => !installed.has(normalizeModelName(m))) : [];
  const state = !enabled ? 'off' : !health.reachable ? 'not_reachable' : missing.length ? 'model_missing' : 'ready';
  const value = {
    mode: localAiMode(),
    enabled,
    enhancement: isEnhancementEnabled(),
    grading: isLocalAiGradingEnabled(),
    state,
    ready: state === 'ready',
    url: displayUrl(),
    local: isLoopbackUrl(baseUrl()),
    reachable: health.reachable,
    version: health.version,
    models: health.models,
    configured,
    missing,
    error: health.reachable ? null : health.error,
    checkedAt: new Date().toISOString(),
    recommended: RECOMMENDED_MODELS,
  };
  if (epoch === cacheEpoch) cache = { at: Date.now(), value };
  return { ...value, queue: queueState() };
}

/** Short human text for a not-ready state (used in notes and errors). */
export const notReadyMessage = (status) => {
  if (!status) return 'The local AI (Ollama) is not available.';
  if (status.state === 'off') return 'Local AI is off on this server (AI_MODE=local).';
  if (status.state === 'not_reachable') {
    return `The local AI (Ollama) is not running or not installed (nothing answers at ${status.url}). Start Ollama, then press "Translate now".`;
  }
  if (status.state === 'model_missing') {
    return `The local AI model ${status.missing.join(', ')} is not installed. Run "ollama pull ${status.missing[0]}" in a terminal, then press "Translate now".`;
  }
  return '';
};
