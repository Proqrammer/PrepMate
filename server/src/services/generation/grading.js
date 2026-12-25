import { env } from '../../config/env.js';
import { generateJSON } from '../ai/index.js';
import { buildGradeAnswerPrompt } from '../ai/prompts.js';
import { gradeOpenAnswerLocal } from '../local/index.js';
import { t } from '../local/i18n.js';
import { gradeWithAnswerAi } from '../answerAi/index.js';
import { gradeWithLocalAi } from '../localAi/tasks.js';
import { isLocalAiEnabled } from '../localAi/status.js';

/**
 * Grading is interactive (the student waits for the HTTP response), so it gets a shorter budget
 * than generation: at most 45 s per attempt and one retry, ~95 s worst case including backoff.
 * The client's request timeout for answers (150 s) is set above this.
 */
export const GRADING_TIMEOUT_MS = 45_000;
export const GRADING_MAX_RETRIES = 1;

/**
 * Grades one open answer. With ANSWER_AI an online model grades first. With the optional local AI (AI_MODE=hybrid or
 * AI_PROVIDER=ollama) the local model grades by meaning (model answer + rubric); any problem (not running,
 * busy, slow, bad output) falls back to the local grader, which compares words. Answers that only copy the
 * question stay with the local grader.
 * (Comparing sentence vectors of the search model was tried: a wrong answer in the right words comes out as
 * similar as a good one, so it cannot grade. See tests/fixtures/grading/answers.js.)
 * @param {{ question: { prompt: string, modelAnswer: string }, answer: string, language?: string, timeoutMs?: number }} input
 *   timeoutMs: the longest wait for the local AI; 0 = words only
 */
export async function gradeOpenAnswerFree({ question, answer, language = 'en', timeoutMs = Infinity }) {
  const modelAnswer = String(question?.modelAnswer ?? '');
  const local = gradeOpenAnswerLocal({ question, answer, language });
  const copied = Number.isFinite(local.details?.novelty) && local.details.novelty < 0.25 && !local.details.otherLanguage;
  if (!copied && timeoutMs > 0 && String(answer ?? '').trim()) {
    const started = Date.now();
    const online = await gradeWithAnswerAi({ question, answer, language, timeoutMs });
    if (online) return { ...online, modelAnswer, gradedBy: 'online_ai' };
    const ai = await gradeWithLocalAi({ question, answer, language, timeoutMs: timeoutMs - (Date.now() - started) });
    if (ai) return { score: ai.score, feedback: ai.feedback, modelAnswer, gradedBy: 'local_ai' };
  }
  // `gradedBy` only when the local AI is in use: the default (local) response shape is unchanged.
  return {
    score: local.score,
    feedback: local.feedback,
    modelAnswer,
    ...(isLocalAiEnabled() ? { gradedBy: 'local' } : {}),
  };
}

/**
 * Grades one open answer against the question's model answer. With AI_PROVIDER=local (default)
 * or ollama it is graded for free (gradeOpenAnswerFree); otherwise by the AI provider.
 * @param {{ question: { prompt: string, modelAnswer: string, explanation?: string }, answer: string, language?: string }} input
 * @returns {Promise<{ score: number, feedback: string, modelAnswer: string }>}
 * @throws {ApiError} 502 AI_PROVIDER_ERROR when the AI fails after retries (AI providers only)
 */
export async function gradeOpenAnswer({ question, answer, language = 'en' }) {
  const modelAnswer = String(question?.modelAnswer ?? '');
  if (typeof answer !== 'string' || !answer.trim()) {
    return { score: 0, feedback: t(language, 'noAnswer'), modelAnswer };
  }
  if (env.AI_PROVIDER === 'local' || env.AI_PROVIDER === 'ollama') {
    return gradeOpenAnswerFree({ question, answer, language });
  }
  const result = await generateJSON(buildGradeAnswerPrompt({ question, answer, language }), {
    timeoutMs: Math.min(GRADING_TIMEOUT_MS, env.AI_REQUEST_TIMEOUT_MS),
    maxRetries: GRADING_MAX_RETRIES,
  });
  const score = Math.min(10, Math.max(0, Math.round(Number(result.score) || 0)));
  return { score, feedback: String(result.feedback || '').trim(), modelAnswer };
}
