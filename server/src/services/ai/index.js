import { env } from '../../config/env.js';
import { ApiError } from '../../utils/ApiError.js';
import { logger } from '../../utils/logger.js';
import { parseJSONResponse, validateTaskOutput, AIOutputError } from './json.js';
import * as anthropic from './providers/anthropic.js';
import * as openai from './providers/openai.js';
import * as gemini from './providers/gemini.js';
import * as mock from './providers/mock.js';
import * as ollama from './providers/ollama.js';

export { LANGUAGES, languageName, normalizeLanguage } from './languages.js';

export const TASKS = Object.freeze(['extract_outline', 'merge_topics', 'topic_notes', 'topic_questions', 'grade_answer']);

const PROVIDERS = Object.freeze({ anthropic, openai, gemini, mock, ollama });

export const MAX_RETRIES = 2;
const DEFAULT_BASE_DELAY_MS = 1000;
const MAX_DELAY_MS = 20_000;

let providerOverride = null;
let baseDelayMs = DEFAULT_BASE_DELAY_MS;

/**
 * Test hook: replace the provider with `{ name, complete, modelFor? }` (null restores env choice).
 * Optional `retryBaseDelayMs` shortens backoff in tests.
 */
export const __setProviderForTests = (provider, { retryBaseDelayMs } = {}) => {
  providerOverride = provider || null;
  baseDelayMs = provider && Number.isFinite(retryBaseDelayMs) ? retryBaseDelayMs : DEFAULT_BASE_DELAY_MS;
};

export const getProvider = () => {
  if (providerOverride) return providerOverride;
  const provider = PROVIDERS[env.AI_PROVIDER];
  if (!provider) throw new ApiError(502, 'The AI service is not configured correctly. Please contact support.', 'AI_PROVIDER_ERROR');
  return provider;
};

class AITimeoutError extends Error {
  constructor(ms) {
    super(`AI request timed out after ${ms} ms`);
    this.name = 'AITimeoutError';
    this.retryable = true;
  }
}

const NETWORK_CODES = new Set([
  'ECONNRESET', 'ECONNREFUSED', 'ECONNABORTED', 'ETIMEDOUT', 'EPIPE', 'EAI_AGAIN', 'ENETUNREACH', 'EHOSTUNREACH',
  'UND_ERR_SOCKET', 'UND_ERR_CONNECT_TIMEOUT', 'UND_ERR_HEADERS_TIMEOUT', 'UND_ERR_BODY_TIMEOUT',
]);

const statusOf = (err) => {
  const status = err?.status ?? err?.statusCode ?? err?.response?.status ?? err?.code;
  return Number.isInteger(status) ? status : Number.isInteger(Number(status)) && String(status).length === 3 ? Number(status) : undefined;
};

/** Decides whether another attempt could succeed. Exported for tests. */
export const isRetryableError = (err) => {
  if (!err) return false;
  if (err.retryable === true) return true; // AIOutputError, AITimeoutError
  const status = statusOf(err);
  if (status !== undefined) return status === 408 || status === 409 || status === 429 || status >= 500;
  // SDK APIConnectionError / APIConnectionTimeoutError (some SDKs only set the class name).
  const name = `${err.name || ''} ${err.constructor?.name || ''}`;
  if (/timeout|connection/i.test(name)) return true;
  const code = err.code || err.cause?.code;
  if (code && NETWORK_CODES.has(code)) return true;
  if (err instanceof TypeError && /fetch failed|network/i.test(err.message)) return true;
  return false;
};

/** Removes anything that looks like an API key from log text. */
const redact = (value) =>
  String(value ?? '')
    .replace(/sk-[A-Za-z0-9_-]{8,}/g, 'sk-***')
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, 'AIza***')
    .slice(0, 500);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const backoffDelay = (attempt, err) => {
  const retryAfter = Number(err?.headers?.get?.('retry-after') ?? err?.headers?.['retry-after']);
  if (Number.isFinite(retryAfter) && retryAfter > 0) return Math.min(retryAfter * 1000, MAX_DELAY_MS);
  const exp = baseDelayMs * 2 ** attempt;
  return Math.min(exp + Math.random() * baseDelayMs, MAX_DELAY_MS);
};

/** Runs one provider call with a hard timeout (even if the SDK ignores the abort signal). */
const callWithTimeout = async (provider, args, timeoutMs, outerSignal) => {
  const controller = new AbortController();
  // R3-C: an outer signal (e.g. "Skip" on a local-AI enhancement) cancels the call too.
  const onOuterAbort = () => controller.abort(Object.assign(new Error('Cancelled'), { name: 'AbortError', retryable: false }));
  if (outerSignal?.aborted) onOuterAbort();
  else outerSignal?.addEventListener?.('abort', onOuterAbort, { once: true });
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const err = new AITimeoutError(timeoutMs);
      controller.abort(err);
      reject(err);
    }, timeoutMs);
  });
  try {
    return await Promise.race([provider.complete({ ...args, signal: controller.signal }), timeout]);
  } catch (err) {
    if (controller.signal.aborted && controller.signal.reason instanceof AITimeoutError) throw controller.signal.reason;
    throw err;
  } finally {
    clearTimeout(timer);
    outerSignal?.removeEventListener?.('abort', onOuterAbort);
  }
};

/**
 * Calls the configured AI provider and returns the parsed (and, for known tasks, validated and
 * normalised) JSON output.
 * Optional overrides: `timeoutMs` per attempt (default env.AI_REQUEST_TIMEOUT_MS) and
 * `maxRetries` (default MAX_RETRIES), e.g. for interactive calls that must answer quickly.
 * @throws {ApiError} 502 AI_PROVIDER_ERROR after the final failed attempt
 */
export async function generateJSON(
  { task, system, prompt, tier = 'smart', maxTokens = 4096, schema },
  { timeoutMs, maxRetries = MAX_RETRIES, provider: providerName, model: modelName, validate, priority = 0, maxWaitMs = Infinity, signal } = {},
) {
  // R3-C: `provider` names a provider explicitly (hybrid mode calls 'ollama' while AI_PROVIDER=local);
  // `validate(parsed)` replaces the task schema (throw AIOutputError to retry); `schema` is a JSON
  // schema for providers with structured output (Ollama); `priority`/`maxWaitMs` queue the call on
  // providers that run one request at a time (withSlot); `signal` cancels it.
  const provider = providerName ? PROVIDERS[providerName] : getProvider();
  if (!provider) throw new ApiError(502, 'The AI service is not configured correctly. Please contact support.', 'AI_PROVIDER_ERROR');
  const model = modelName ?? (provider.modelFor ? provider.modelFor(tier) : undefined);
  const fallbackTimeoutMs = provider.defaultTimeoutMs ?? env.AI_REQUEST_TIMEOUT_MS;
  const attemptTimeoutMs = Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : fallbackTimeoutMs;
  const retries = Number.isInteger(maxRetries) && maxRetries >= 0 ? maxRetries : MAX_RETRIES;
  let lastError;
  let activePrompt = prompt;

  for (let attempt = 0; attempt <= retries; attempt += 1) {
    const started = Date.now();
    try {
      const call = () => callWithTimeout(provider, { task, system, prompt: activePrompt, model, tier, maxTokens, schema }, attemptTimeoutMs, signal);
      const raw = provider.withSlot ? await provider.withSlot(call, { priority, maxWaitMs, signal }) : await call();
      const parsed = parseJSONResponse(raw);
      const data = validate ? validate(parsed) : validateTaskOutput(task, parsed);
      logger.debug(`AI ${provider.name}/${task} ok`, { model, attempt, ms: Date.now() - started });
      return data;
    } catch (err) {
      lastError = err;
      const retryable = isRetryableError(err);
      logger.warn(`AI ${provider.name}/${task} attempt ${attempt + 1} failed`, {
        model,
        status: statusOf(err),
        error: redact(err?.message),
        retryable,
      });
      if (!retryable || attempt === retries || signal?.aborted) break;
      if (err instanceof AIOutputError) {
        activePrompt = `${prompt}\n\nCORRECTION REQUIRED: Your previous output was invalid (${String(err.message).slice(0, 220)}). Output ONLY one valid JSON object matching the required shape.`;
        continue;
      }
      await sleep(backoffDelay(attempt, err));
    }
  }

  const status = statusOf(lastError);
  const message =
    status === 401 || status === 403
      ? 'The AI service is not configured correctly. Please contact support.'
      : status === 404
        ? 'The configured AI model is unavailable. Please contact support.'
        : status === 400 || status === 413 || status === 422
          ? 'The AI service could not process this content. Try again or with smaller materials.'
          : 'The AI service is temporarily unavailable. Please try again in a few minutes.';
  logger.error(`AI ${provider.name}/${task} failed permanently`, { status, error: redact(lastError?.message) });
  const error = new ApiError(502, message, 'AI_PROVIDER_ERROR');
  error.cause = lastError; // R3-C: callers with a fallback (local AI) inspect the reason
  throw error;
}
