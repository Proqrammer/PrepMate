import { env } from '../../config/env.js';
import { logger } from '../../utils/logger.js';
import { generateJSON, normalizeLanguage } from '../ai/index.js';
import { AIOutputError } from '../ai/json.js';
import { modelFor } from '../ai/providers/ollama.js';
import { buildLocalGradePrompt, buildMatchPrompt, buildTestPrompt, TEST_SENTENCE, validateTranslateMarkdown } from './prompts.js';
import { getLocalAiStatus, invalidateLocalAiStatus, isLocalAiGradingEnabled } from './status.js';
import { findSwap } from './swapCheck.js';

const NETWORK_CODES = new Set(['ECONNREFUSED', 'ECONNRESET', 'EHOSTUNREACH', 'ENETUNREACH', 'EAI_AGAIN', 'ENOTFOUND', 'EPIPE']);

/** The underlying reason of a failed local-AI call (generateJSON wraps it in ApiError.cause). */
export const rootCause = (err) => err?.cause ?? err;

/** True when the model did not answer in time (too slow for this computer, or hanging). */
export const isTimeoutError = (err) => {
  const cause = rootCause(err);
  return cause?.name === 'AITimeoutError' || cause?.code === 'ETIMEDOUT';
};

/** True when Ollama itself is gone (not running, crashed) or the model is not installed. */
export const isUnavailableError = (err) => {
  const cause = rootCause(err);
  return Boolean(cause?.modelMissing || NETWORK_CODES.has(cause?.code) || NETWORK_CODES.has(cause?.cause?.code));
};

const GRADED_BY = {
  en: (m) => `Graded by the local AI on this computer (${m}). Check it against the model answer.`,
  az: (m) => `Bu kompüterdəki lokal süni intellekt (${m}) tərəfindən qiymətləndirildi. Nümunə cavabla müqayisə edin.`,
  tr: (m) => `Bu bilgisayardaki yerel yapay zekâ (${m}) tarafından puanlandı. Örnek cevapla karşılaştırın.`,
  lt: (m) => `Įvertino vietinis DI šiame kompiuteryje (${m}). Palyginkite su pavyzdiniu atsakymu.`,
  ru: (m) => `Оценено локальным ИИ на этом компьютере (${m}). Сверьте с образцовым ответом.`,
};
const MIXED_UP = {
  en: (names) => `It looks like you mixed up ${names}: what you write about one belongs to the other. Compare your answer with the model answer.`,
  az: (names) => `Görünür, bunları qarışdırmısınız: ${names}. Biri haqqında yazdığınız digərinə aiddir. Cavabınızı nümunə cavabla müqayisə edin.`,
  tr: (names) => `Görünüşe göre şunları karıştırdınız: ${names}. Biri hakkında yazdığınız diğerine ait. Cevabınızı örnek cevapla karşılaştırın.`,
  lt: (names) => `Atrodo, kad supainiojote: ${names}. Tai, ką rašote apie vieną, tinka kitam. Palyginkite savo atsakymą su pavyzdiniu.`,
  ru: (names) => `Похоже, вы перепутали: ${names}. То, что вы пишете об одном, относится к другому. Сравните ответ с образцовым.`,
};
/** The most points for an answer that says of one thing what belongs to the other. */
const MIXED_UP_MAX = 3;
/** Only an answer with more points than that has something to lose, and the check needs this much time. */
const SWAP_CHECK_MIN_MS = 1000;

export const gradedByLine = (language, model) => (GRADED_BY[normalizeLanguage(language)] ?? GRADED_BY.en)(model);

/** The names the answer mixes up, or null. The grade does not depend on it: any problem means "no". */
const swappedNames = async ({ question, answer, deadline }) => {
  const choose = async (statement, descriptions) => {
    const remaining = deadline - Date.now();
    if (remaining < SWAP_CHECK_MIN_MS) throw new Error('no time left');
    const { choice } = await generateJSON(buildMatchPrompt({ statement, descriptions }), {
      provider: 'ollama',
      timeoutMs: Math.min(remaining, 10_000),
      maxRetries: 0,
      priority: 10,
      maxWaitMs: Math.min(5000, remaining / 2),
      validate: (data) => {
        if (!Number.isInteger(data?.choice) || data.choice < 0 || data.choice > descriptions.length) throw new AIOutputError('match_statement: no valid choice');
        return data;
      },
    });
    return choice - 1;
  };
  try {
    return await findSwap({ question, answer, choose });
  } catch (err) {
    logger.debug('Swap check skipped', { error: String(rootCause(err)?.message || err?.message).slice(0, 200) });
    return null;
  }
};

/**
 * Grades an open answer with the local AI (model answer + rubric). Returns null — so the caller
 * uses the free local grader — when local-AI grading is off, Ollama is not ready, busy for too
 * long, too slow (OLLAMA_GRADING_TIMEOUT_MS in total, or `timeoutMs` when that is less) or gives unusable output twice.
 * @returns {Promise<{ score: number, feedback: string, gradedBy: 'local_ai', model: string } | null>}
 */
export async function gradeWithLocalAi({ question, answer, language = 'en', timeoutMs = Infinity }) {
  if (!isLocalAiGradingEnabled()) return null;
  const status = await getLocalAiStatus({ timeoutMs: 1500 });
  if (!status.ready) return null;
  const model = modelFor('fast');
  const deadline = Date.now() + Math.min(env.OLLAMA_GRADING_TIMEOUT_MS, timeoutMs);
  const request = buildLocalGradePrompt({ question, answer, language });
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const remaining = deadline - Date.now();
    if (remaining < 500) break;
    try {
      const result = await generateJSON(request, {
        provider: 'ollama',
        timeoutMs: remaining,
        maxRetries: 0,
        priority: 10, // before queued background translations
        maxWaitMs: Math.max(0, Math.min(20_000, remaining / 2)),
      });
      const score = Math.min(10, Math.max(0, Math.round(Number(result.score) || 0)));
      const mixedUp = score > MIXED_UP_MAX ? await swappedNames({ question, answer, deadline }) : null;
      if (mixedUp) {
        const names = mixedUp.map((name) => `“${name}”`).join(', ');
        const line = (MIXED_UP[normalizeLanguage(language)] ?? MIXED_UP.en)(names);
        return { score: MIXED_UP_MAX, feedback: `${line}\n${gradedByLine(language, model)}`, gradedBy: 'local_ai', model };
      }
      const feedback = String(result.feedback || '').trim();
      return { score, feedback: `${feedback}\n${gradedByLine(language, model)}`.slice(0, 4000), gradedBy: 'local_ai', model };
    } catch (err) {
      const cause = rootCause(err);
      logger.warn('Local AI grading failed, using the local grader', { error: String(cause?.message || err?.message).slice(0, 200) });
      if (isUnavailableError(err)) invalidateLocalAiStatus();
      if (!(cause instanceof AIOutputError)) break; // only malformed output is worth a second try
    }
  }
  return null;
}

/**
 * "Test" button: translates one sentence. Never throws for local-AI problems: returns ok false with
 * a message the student can act on.
 */
export async function runLocalAiTest({ language = 'az' } = {}) {
  const to = normalizeLanguage(language) === 'en' ? 'az' : normalizeLanguage(language);
  const status = await getLocalAiStatus({ force: true });
  const base = { language: to, input: TEST_SENTENCE, model: modelFor('smart') };
  if (!status.ready) return { ...base, ok: false, state: status.state, output: null, ms: 0 };
  const started = Date.now();
  try {
    const output = await generateJSON(buildTestPrompt(to), {
      provider: 'ollama',
      timeoutMs: Math.max(env.OLLAMA_TIMEOUT_MS, 60_000),
      maxRetries: 1,
      priority: 5,
      maxWaitMs: 30_000,
      validate: validateTranslateMarkdown(TEST_SENTENCE),
    });
    return { ...base, ok: true, state: 'ready', output, ms: Date.now() - started };
  } catch (err) {
    if (isUnavailableError(err)) invalidateLocalAiStatus();
    const cause = rootCause(err);
    const busy = cause?.code === 'OLLAMA_BUSY';
    return {
      ...base,
      ok: false,
      state: busy ? 'busy' : 'error',
      output: null,
      ms: Date.now() - started,
      error: busy
        ? 'The local AI is busy translating your notes. Try the test again in a minute.'
        : `The local AI did not give a usable answer: ${String(cause?.message || err?.message).slice(0, 200)}`,
    };
  }
}
