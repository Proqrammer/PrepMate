/**
 * Questions about one subject, answered from the student's own materials: the best places are found
 * by word search, then the online AI (ANSWER_AI) or the free local AI (Ollama) writes an answer from them. Without AI the
 * places themselves are the answer.
 */
import mongoose from 'mongoose';
import { Material, Topic } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { logger } from '../utils/logger.js';
import { generateJSON } from './ai/index.js';
import { answerAiOn, askAnswerAi } from './answerAi/index.js';
import { modelFor } from './ai/providers/ollama.js';
import { buildAnswerPrompt, buildSearchPrompt, validateAnswer, validateSearch } from './chat/prompts.js';
import { buildPassages, indexPassages, quoteFrom, searchPassages } from './chat/retrieval.js';
import { getLocalAiStatus, invalidateLocalAiStatus } from './localAi/status.js';
import { isUnavailableError, rootCause } from './localAi/tasks.js';
import { detectLanguage } from './local/text.js';
import { assertSubjectOwned } from './subject.service.js';

const ANSWER_TIMEOUT_MS = 90_000;
const MAX_CONTEXT_CHARS = 5500;
const CACHED_SUBJECTS = 5;

const cache = new Map(); // subject id → { key, index, language }

async function subjectIndex(userId, subjectId) {
  const scope = { owner: userId, subject: subjectId, status: 'ready', role: mongoose.trusted({ $ne: 'exam_questions' }) }; // old documents have no role
  const versions = await Material.find(scope, { updatedAt: 1 }).sort({ createdAt: 1 }).lean();
  if (!versions.length) throw new ApiError(409, 'Upload course materials first: questions are answered from them.', 'NO_MATERIALS');
  const key = versions.map((m) => `${m._id}:${m.updatedAt?.getTime()}`).join(',');
  const id = `${userId}:${subjectId}`;
  const cached = cache.get(id);
  if (cached?.key === key) return cached;
  const materials = await Material.find(scope).select('+text originalName').sort({ createdAt: 1 }).lean();
  const passages = buildPassages(materials);
  const language = detectLanguage(passages.map((p) => p.text).join('\n')).lang ?? 'en';
  const entry = { key, language, index: indexPassages(passages, language) };
  cache.delete(id);
  cache.set(id, entry);
  if (cache.size > CACHED_SUBJECTS) cache.delete(cache.keys().next().value);
  return entry;
}

/** Language of the answer: that of the question; Azerbaijani and Turkish are easily mixed up in a short text. */
export const answerLanguage = (question, interfaceLanguage = 'en') => {
  const { lang, confidence } = detectLanguage(question);
  if (!lang || confidence < 0.15) return interfaceLanguage;
  const close = ['az', 'tr'];
  return close.includes(lang) && close.includes(interfaceLanguage) ? interfaceLanguage : lang;
};

const publicSource = (query, language) => ({ passage }) => ({
  material: passage.material,
  name: passage.name,
  number: passage.number,
  quote: quoteFrom(passage.text, query, language),
});

/** One entry per slide or page. */
const uniquePlaces = (sources) => sources.filter((s, i) => sources.findIndex((o) => o.material === s.material && o.number === s.number) === i);

/**
 * `answerIn`: 'question' (language of the question) or 'materials' (most exact with a small model).
 * @returns {Promise<{ mode: 'ai'|'passages', found: boolean, answer: string|null, model: string|null,
 *   online: boolean, sources: Array<{ material, name, number, quote }> }>}
 */
export async function askSubject(userId, subjectId, { question, history = [], language: interfaceLanguage, answerIn = 'question' }) {
  await assertSubjectOwned(userId, subjectId);
  const { index, language: materialsLanguage } = await subjectIndex(userId, subjectId);
  const status = await getLocalAiStatus({ timeoutMs: 1500 });
  const questionLanguage = answerLanguage(question, interfaceLanguage);
  const language = answerIn === 'materials' ? materialsLanguage : questionLanguage;
  const options = { provider: 'ollama', timeoutMs: ANSWER_TIMEOUT_MS, maxRetries: 1, priority: 20, maxWaitMs: 60_000 };

  /** The online AI first, then the local one. Throws when both give nothing. */
  const write = async (request, validate) => {
    const online = await askAnswerAi(request, { validate });
    if (online) return { ...online, online: true };
    if (!status.ready) throw new Error('no AI is available');
    return { data: await generateJSON(request, { ...options, validate }), model: modelFor(request.tier), online: false };
  };

  let query = question;
  let searchQuestion = question;
  const useAi = status.ready || answerAiOn();
  if (useAi && (history.length || questionLanguage !== materialsLanguage)) {
    try {
      const topics = await Topic.find({ owner: userId, subject: subjectId }, { title: 1 }).sort({ order: 1 }).limit(20).lean();
      const { data: search } = await write(
        buildSearchPrompt({ question, turns: history.slice(-2), materialsLanguage, titles: topics.map((topic) => topic.title) }),
        validateSearch,
      );
      searchQuestion = search.question || question;
      query = `${question}\n${searchQuestion}\n${search.keywords.join('\n')}`;
    } catch (err) {
      logger.warn('Chat: the search question could not be prepared', { error: String(rootCause(err)?.message).slice(0, 200) });
    }
  }

  const hits = searchPassages(index, query, 7);
  const asSource = publicSource(query, materialsLanguage);
  // Nothing in the materials fits. The online AI can still answer "tell me a joke"; the small local model invents facts then.
  if (!hits.length) {
    const reply = await askAnswerAi(buildAnswerPrompt({ question, turns: history.slice(-2), passages: [], language }), { validate: validateAnswer(0) });
    return { mode: useAi ? 'ai' : 'passages', found: false, answer: reply?.data.answer ?? null, model: reply?.model ?? null, online: Boolean(reply), sources: [] };
  }

  if (useAi) {
    const chosen = [];
    let chars = 0;
    for (const hit of hits) {
      if (chosen.length && chars + hit.passage.text.length > MAX_CONTEXT_CHARS) break;
      chosen.push(hit);
      chars += hit.passage.text.length;
    }
    try {
      const { data: result, model, online } = await write(
        buildAnswerPrompt({ question, searchQuestion, turns: history.slice(-2), passages: chosen.map((hit) => hit.passage), language }),
        validateAnswer(chosen.length),
      );
      const used = result.sources.length ? result.sources.map((n) => chosen[n - 1]) : chosen.slice(0, result.found ? 2 : 0);
      return { mode: 'ai', found: result.found, answer: result.answer, model, online, sources: uniquePlaces(used.map(asSource)) };
    } catch (err) {
      if (isUnavailableError(err)) invalidateLocalAiStatus();
      logger.warn('Chat: the AI gave no answer, showing the places in the materials', { error: String(rootCause(err)?.message).slice(0, 200) });
    }
  }
  return { mode: 'passages', found: true, answer: null, model: null, online: false, sources: uniquePlaces(hits.slice(0, 5).map(asSource)) };
}
