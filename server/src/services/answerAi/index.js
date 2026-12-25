/**
 * Optional online AI (ANSWER_AI) for two things only: the chat about a subject and the grading of open answers.
 * Packs (notes, questions, cards) never use it. Every problem (no key, limit reached, no internet, bad output) gives null,
 * and the caller goes on with the local AI or without AI.
 */
import { ANSWER_AI_PROVIDERS, env } from '../../config/env.js';
import { logger } from '../../utils/logger.js';
import { generateJSON } from '../ai/index.js';
import { gradeText } from '../localAi/gradeTexts.js';
import { buildLocalGradePrompt } from '../localAi/prompts.js';
import { regionAllowsAnswerAi } from './region.js';

const TIMEOUT_MS = 30_000;
const MIN_TIME_MS = 1000;
const PAUSE_MS = 60_000; // after "too many requests" or a failure of the company
const LONG_PAUSE_MS = 10 * 60_000; // wrong key or model: only the operator can repair that

let day = '';
let used = 0;
let pausedUntil = 0;

export const answerAiOn = () => ANSWER_AI_PROVIDERS.includes(env.ANSWER_AI) && regionAllowsAnswerAi();

/** Counted for the whole installation, in memory: a restart begins at 0. The bill itself is limited at the company. */
const takeOne = () => {
  const today = new Date().toISOString().slice(0, 10);
  if (today !== day) {
    day = today;
    used = 0;
  }
  if (used >= env.ANSWER_AI_DAILY_LIMIT) return false;
  used += 1;
  return true;
};

export const resetAnswerAi = () => {
  day = '';
  used = 0;
  pausedUntil = 0;
};

const pauseFor = (cause) => {
  const status = Number(cause?.status ?? cause?.code);
  if ([401, 403, 404].includes(status)) return LONG_PAUSE_MS;
  return status === 429 || status >= 500 ? PAUSE_MS : 0;
};

/** @returns {Promise<{ data: object, model: string } | null>} */
export async function askAnswerAi(request, { validate, timeoutMs = Infinity } = {}) {
  if (!answerAiOn() || timeoutMs < MIN_TIME_MS || Date.now() < pausedUntil || !takeOne()) return null;
  try {
    const data = await generateJSON(request, {
      provider: env.ANSWER_AI,
      model: env.ANSWER_AI_MODEL,
      timeoutMs: Math.min(TIMEOUT_MS, timeoutMs),
      maxRetries: 0,
      validate,
    });
    return { data, model: env.ANSWER_AI_MODEL };
  } catch (err) {
    const pause = pauseFor(err.cause);
    if (pause) pausedUntil = Date.now() + pause;
    logger.warn('The online AI gave no answer, going on without it', { task: request.task, status: err.cause?.status, pausedSeconds: pause / 1000 });
    return null;
  }
}

/** @returns {Promise<{ score: number, feedback: string } | null>} */
export async function gradeWithAnswerAi({ question, answer, language = 'en', timeoutMs }) {
  const result = await askAnswerAi(buildLocalGradePrompt({ question, answer, language }), { timeoutMs });
  if (!result) return null;
  const score = Math.min(10, Math.max(0, Math.round(Number(result.data.score) || 0)));
  const line = gradeText(language, 'gradedOnline', { model: result.model });
  return { score, feedback: `${String(result.data.feedback || '').trim().slice(0, 3800)}\n${line}` };
}
