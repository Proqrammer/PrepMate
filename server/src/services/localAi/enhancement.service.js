import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { AiEnhancement, ACTIVE_ENHANCEMENT_STATUSES, Job, Subject, Topic, TopicTranslation } from '../../models/index.js';
import { ApiError } from '../../utils/ApiError.js';
import { logger } from '../../utils/logger.js';
import { generateJSON, languageName, normalizeLanguage } from '../ai/index.js';
import { modelFor } from '../ai/providers/ollama.js';
import { detectLanguage } from '../local/text.js';
import {
  buildSimpleExplanationPrompt,
  buildTranslateGlossaryPrompt,
  buildTranslateMarkdownPrompt,
  buildTranslateTopicPrompt,
  splitMarkdown,
  topicMaterialText,
  topicSourceSentences,
  validateSimpleExplanation,
  validateTranslateGlossary,
  validateTranslateMarkdown,
  validateTranslateTopic,
} from './prompts.js';
import { getLocalAiStatus, invalidateLocalAiStatus, isEnhancementEnabled, notReadyMessage } from './status.js';
import { isTimeoutError, isUnavailableError, rootCause } from './tasks.js';

/**
 * R3-C hybrid mode: after the local engine delivered the study pack, the local AI (Ollama)
 * enhances it in the background, one subject at a time and one request at a time:
 *   1. translates each topic (title, summary, explanation, key points) into the subject's
 *      explanation language — stored in TopicTranslation, the topic stays untouched;
 *   2. translates the glossary (key-term definitions; the English term is kept);
 *   3. writes a short "simple explanation" per topic grounded only in the topic's own sentences.
 * Work is fingerprinted (hash of the student's visible version), so a run skips what is up to date:
 * runs are resumable after Skip, a failure or a restart, and edited topics are translated again.
 */

const GLOSSARY_BATCH = 12;
const MARKDOWN_PART_CHARS = 2500;
const MAX_EXPLANATION_CHARS = 120_000; // TopicTranslation.explanation (updates skip schema validation)
/** A run gives up after this many steps in a row without an answer, so it cannot block the queue for hours. */
const MAX_TIMEOUTS_IN_A_ROW = 2;
const filters = {
  active: (extra = {}) => ({ ...extra, status: mongoose.trusted({ $in: ACTIVE_ENHANCEMENT_STATUSES }) }),
  activeJob: (subjectId, exceptJobId = null) => ({
    subject: subjectId,
    status: mongoose.trusted({ $in: ['queued', 'running'] }),
    ...(exceptJobId ? { _id: mongoose.trusted({ $ne: exceptJobId }) } : {}),
  }),
  otherOwner: (ownerId) => ({ owner: mongoose.trusted({ $ne: ownerId }) }),
  staleTranslations: (subjectId, topicIds) => ({ subject: subjectId, topic: mongoose.trusted({ $nin: topicIds }) }),
};

// ---------------------------------------------------------------------------
// Fingerprints and languages
// ---------------------------------------------------------------------------

const sha = (value) => crypto.createHash('sha1').update(JSON.stringify(value)).digest('hex').slice(0, 24);

/** Fingerprints of the topic fields each part is made from (the student's visible version). */
export const topicHashes = (topic, language) => {
  const terms = (topic.keyTerms ?? []).map((t) => [t.term, t.definition]);
  const keyPoints = topic.keyPoints ?? [];
  return {
    text: sha(['text-1', language, topic.title, topic.summary, topic.explanation, keyPoints]),
    terms: sha(['terms-1', language, terms]),
    simple: sha(['simple-1', language, topic.title, topic.summary, topic.explanation, keyPoints, topic.examples ?? [], terms]),
  };
};

/**
 * Language of a topic's notes; null when unclear. Only text extracted from the materials counts
 * (the local engine writes headings and tips in the explanation language). Short topics use the
 * language of the whole subject (`fallback`).
 */
export const topicLanguage = (topic, fallback = null) => {
  const text = topicMaterialText(topic);
  const { lang, confidence } = detectLanguage(text);
  if (lang && (text.length >= 300 || (!fallback && confidence > 0))) return lang;
  return fallback ?? lang;
};

/** Language of the subject's notes as a whole (all topics' material sentences). */
export const subjectLanguage = (topics) => detectLanguage(topics.map(topicMaterialText).join('\n')).lang;

const settingsOf = (subject) => ({
  translate: subject?.localAi?.translate !== false,
  simple: subject?.localAi?.simple !== false,
});

// ---------------------------------------------------------------------------
// Run documents
// ---------------------------------------------------------------------------

const PUBLIC_RUN_FIELDS = ['status', 'phase', 'step', 'done', 'total', 'failed', 'note', 'model', 'language', 'trigger', 'queuedAt', 'startedAt', 'finishedAt'];
export const publicRun = (run) => {
  if (!run) return null;
  const out = { id: String(run._id ?? run.id), job: run.job ? String(run.job) : null };
  for (const key of PUBLIC_RUN_FIELDS) out[key] = run[key] ?? null;
  return out;
};

/**
 * Writes the progress/result of a run the worker holds. Only while it is still that run: after Skip or
 * after a new generation queued it again (startedAt null), a late write must not change it.
 */
const updateRun = (run, set) => AiEnhancement.updateOne({ _id: run._id, status: 'running', startedAt: run.startedAt }, { $set: set }).catch((err) => {
  logger.warn('Could not update the local-AI run', { error: err.message });
});

/**
 * Creates (or replaces) the subject's run as queued. Returns null when a run is already active
 * (unique index on subject + status check).
 */
const queueRun = async ({ ownerId, subjectId, jobId = null, trigger, language }) => {
  const fields = {
    owner: ownerId,
    subject: subjectId,
    job: jobId,
    trigger,
    language,
    status: 'queued',
    phase: null,
    step: 'Waiting for the local AI',
    done: 0,
    total: 0,
    failed: 0,
    note: '',
    model: modelFor('smart'),
    queuedAt: new Date(),
    startedAt: null,
    finishedAt: null,
  };
  const existing = await AiEnhancement.findOne({ subject: subjectId }).select({ status: 1 }).lean();
  if (existing && ACTIVE_ENHANCEMENT_STATUSES.includes(existing.status)) {
    if (trigger !== 'generation') return null;
    // A generation replaced the topics: restart from the new pack.
    abortRun(existing._id);
    return AiEnhancement.findOneAndUpdate({ subject: subjectId, owner: ownerId }, { $set: fields }, { upsert: true, returnDocument: 'after' }).lean();
  }
  if (trigger === 'generation') {
    return AiEnhancement.findOneAndUpdate({ subject: subjectId, owner: ownerId }, { $set: fields }, { upsert: true, returnDocument: 'after' }).lean();
  }
  try {
    return await AiEnhancement.findOneAndUpdate(
      { subject: subjectId, owner: ownerId, status: mongoose.trusted({ $nin: ACTIVE_ENHANCEMENT_STATUSES }) },
      { $set: fields },
      { upsert: true, returnDocument: 'after' },
    ).lean();
  } catch (err) {
    if (err?.code === 11000) return null;
    throw err;
  }
};

const recordSkipped = ({ ownerId, subjectId, jobId, trigger, language, note }) =>
  AiEnhancement.findOneAndUpdate(
    { subject: subjectId, owner: ownerId },
    {
      $set: {
        owner: ownerId,
        subject: subjectId,
        job: jobId,
        trigger,
        language,
        status: 'skipped',
        phase: null,
        step: '',
        done: 0,
        total: 0,
        failed: 0,
        note,
        model: modelFor('smart'),
        queuedAt: new Date(),
        startedAt: null,
        finishedAt: new Date(),
      },
    },
    { upsert: true, returnDocument: 'after' },
  ).lean();

// ---------------------------------------------------------------------------
// Worker: one run at a time, in this process
// ---------------------------------------------------------------------------

let stopped = false;
let draining = null;
let wakeRequested = false;
const controllers = new Map(); // runId → { controller, subjectId, ownerId }

function abortRun(runId) {
  controllers.get(String(runId))?.controller.abort();
}

export function cancelSubjectEnhancements(subjectId) {
  const target = String(subjectId);
  for (const { controller, subjectId: sid } of controllers.values()) {
    if (sid === target) controller.abort();
  }
}

export function cancelOwnerEnhancements(ownerId) {
  const target = String(ownerId);
  for (const { controller, ownerId: oid } of controllers.values()) {
    if (oid === target) controller.abort();
  }
}

const claimNext = (filter) =>
  AiEnhancement.findOneAndUpdate(
    { status: 'queued', ...filter },
    { $set: { status: 'running', startedAt: new Date(), step: 'Starting the local AI' } },
    { sort: { queuedAt: 1, _id: 1 }, returnDocument: 'after' },
  ).lean();

const wake = () => {
  wakeRequested = true;
  if (stopped || draining) return;
  draining = (async () => {
    let lastOwner = null;
    while (!stopped) {
      wakeRequested = false;
      // A run can take an hour: students take turns, one student's many subjects do not go first.
      const run = (lastOwner && (await claimNext(filters.otherOwner(lastOwner)))) || (await claimNext({}));
      if (!run) {
        if (wakeRequested) continue;
        break;
      }
      lastOwner = run.owner;
      await processRun(run).catch(async (err) => {
        logger.error('Local-AI enhancement crashed', err);
        // Never leave it 'running': the student could not start it again.
        await updateRun(run, {
          status: 'failed',
          phase: null,
          step: '',
          finishedAt: new Date(),
          note: 'The local AI stopped because of an unexpected error. Finished topics are kept; press "Translate now" to continue.',
        });
      });
    }
  })()
    .catch((err) => logger.error('Local-AI enhancement queue failed', err))
    .finally(() => {
      draining = null;
      if (!stopped && wakeRequested) wake();
    });
};

/** Startup: runs left queued/running by a previous process are marked interrupted (resumable). */
export async function recoverInterruptedEnhancements() {
  stopped = false;
  const { modifiedCount } = await AiEnhancement.updateMany(filters.active(), {
    $set: {
      status: 'interrupted',
      step: '',
      finishedAt: new Date(),
      note: 'The server restarted while the local AI was working. Finished topics are kept; press "Translate now" to continue.',
    },
  });
  if (modifiedCount) logger.warn(`Marked ${modifiedCount} interrupted local-AI run(s)`);
}

/** Stops the worker (shutdown, tests): aborts the current call and waits for the loop to end. */
export async function stopEnhancementQueue() {
  stopped = true;
  for (const { controller } of controllers.values()) controller.abort();
  if (draining) await draining.catch(() => {});
}

/** Test helper: lets the worker run again after stopEnhancementQueue(). */
export const restartEnhancementQueue = () => {
  stopped = false;
  wake();
};

/** Test helper: resolves when the worker is idle. */
export async function waitForEnhancementIdle(timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  while (draining) {
    if (Date.now() > deadline) throw new Error('local-AI enhancement still running');
    await draining.catch(() => {});
  }
}

const PHASE_TEXT = {
  translate: (i, n) => `Translating with local AI (${i}/${n})`,
  glossary: (i, n) => `Translating the glossary with local AI (${i}/${n})`,
  simple: (i, n) => `Writing simple explanations with local AI (${i}/${n})`,
};

/** Work items of a subject: only what is missing or out of date. */
const planWork = async (subject, topics, language) => {
  const settings = settingsOf(subject);
  const existing = new Map(
    (await TopicTranslation.find({ subject: subject._id, owner: subject.owner, language }).select({ topic: 1, hashes: 1 }).lean()).map(
      (t) => [String(t.topic), t],
    ),
  );
  const items = { translate: [], glossary: [], simple: [] };
  const fallback = subjectLanguage(topics) ?? 'en';
  for (const topic of topics) {
    const hashes = topicHashes(topic, language);
    const done = existing.get(String(topic._id))?.hashes ?? {};
    const from = topicLanguage(topic, fallback) ?? 'en';
    if (settings.translate && from !== language) {
      if (done.text !== hashes.text) items.translate.push(topic._id);
      if ((topic.keyTerms ?? []).length && done.terms !== hashes.terms) items.glossary.push(topic._id);
    }
    if (settings.simple && done.simple !== hashes.simple) items.simple.push(topic._id);
  }
  return { settings, items, fallback };
};

const saveTranslation = (topic, language, set) =>
  TopicTranslation.updateOne(
    { topic: topic._id, language },
    { $set: { ...set, model: modelFor('smart') }, $setOnInsert: { owner: topic.owner, subject: topic.subject, topic: topic._id, language } },
    { upsert: true },
  );

const callOllama = (request, validate, signal) => generateJSON(request, { provider: 'ollama', validate, signal, maxRetries: 2 });

const translateTopicText = async (topic, from, to, signal) => {
  const source = { title: topic.title, summary: topic.summary ?? '', keyPoints: topic.keyPoints ?? [] };
  const head = await callOllama(buildTranslateTopicPrompt({ ...source, from, to }), validateTranslateTopic(source), signal);
  const parts = splitMarkdown(topic.explanation, MARKDOWN_PART_CHARS);
  const translatedParts = [];
  for (let i = 0; i < parts.length; i += 1) {
    translatedParts.push(
      await callOllama(
        buildTranslateMarkdownPrompt({ markdown: parts[i], from, to, part: i + 1, parts: parts.length }),
        validateTranslateMarkdown(parts[i]),
        signal,
      ),
    );
  }
  return { ...head, explanation: translatedParts.join('\n\n').slice(0, MAX_EXPLANATION_CHARS) };
};

const translateGlossary = async (topic, from, to, signal) => {
  const terms = topic.keyTerms ?? [];
  const out = [];
  for (let i = 0; i < terms.length; i += GLOSSARY_BATCH) {
    const batch = terms.slice(i, i + GLOSSARY_BATCH).map(({ term, definition }) => ({ term, definition }));
    out.push(...(await callOllama(buildTranslateGlossaryPrompt({ terms: batch, from, to }), validateTranslateGlossary(batch), signal)));
  }
  return out;
};

const writeSimpleExplanation = async (topic, from, to, signal) => {
  const sources = topicSourceSentences(topic);
  if (sources.length < 2) return [];
  return callOllama(
    buildSimpleExplanationPrompt({ title: topic.title, sentences: sources, language: to }),
    validateSimpleExplanation({ sources, sameLanguage: from === to, language: to }),
    signal,
  );
};

/** Does one work item with the topic as it is NOW (the student may have edited it meanwhile). */
const runItem = async (phase, topicId, run, signal) => {
  const topic = await Topic.findOne({ _id: topicId, owner: run.owner }).lean();
  if (!topic) return; // removed meanwhile
  const to = run.language;
  const from = topicLanguage(topic, run.sourceLanguage) ?? 'en';
  const hashes = topicHashes(topic, to);
  // The subject/topic may be deleted while the model works: never write for data that is gone.
  const stillThere = () => Topic.exists({ _id: topic._id, owner: run.owner });
  if (phase === 'translate') {
    const t = await translateTopicText(topic, from, to, signal);
    if (!(await stillThere())) return;
    await saveTranslation(topic, to, {
      sourceLanguage: from,
      title: t.title,
      summary: t.summary,
      explanation: t.explanation,
      keyPoints: t.keyPoints,
      'hashes.text': hashes.text,
      textAt: new Date(),
    });
  } else if (phase === 'glossary') {
    const keyTerms = await translateGlossary(topic, from, to, signal);
    if (!(await stillThere())) return;
    await saveTranslation(topic, to, { sourceLanguage: from, keyTerms, 'hashes.terms': hashes.terms, termsAt: new Date() });
  } else {
    const simple = await writeSimpleExplanation(topic, from, to, signal);
    if (!(await stillThere())) return;
    await saveTranslation(topic, to, { sourceLanguage: from, simple, 'hashes.simple': hashes.simple, simpleAt: new Date() });
  }
};

/** Why a run must stop now (Skip pressed, subject deleted, a new generation started), or null. */
const stopReason = async (run) => {
  const [current, subjectExists, generating] = await Promise.all([
    AiEnhancement.findOne({ _id: run._id }).select({ status: 1 }).lean(),
    Subject.exists({ _id: run.subject, owner: run.owner }),
    // The generation that queued this run is still finishing; only a newer one stops the run.
    Job.exists(filters.activeJob(run.subject, run.job)),
  ]);
  if (!current || !subjectExists) return { status: null };
  if (current.status !== 'running') return { status: current.status };
  if (generating) return { status: 'cancelled', note: 'A new generation started; the local AI continues after it.' };
  return null;
};

async function processRun(run) {
  const runId = run._id;
  const controller = new AbortController();
  controllers.set(String(runId), { controller, subjectId: String(run.subject), ownerId: String(run.owner) });
  const finish = (status, note, extra = {}) =>
    updateRun(run, { status, note, step: '', phase: null, finishedAt: new Date(), ...extra });
  try {
    const subject = await Subject.findOne({ _id: run.subject, owner: run.owner }).lean();
    if (!subject) {
      await AiEnhancement.deleteOne({ _id: runId });
      return;
    }
    const language = normalizeLanguage(run.language || subject.language);
    const status = await getLocalAiStatus({ force: true });
    if (!status.ready) {
      await finish('skipped', `${notReadyMessage(status)} Your study pack is complete without it.`);
      return;
    }
    const topics = await Topic.find({ subject: subject._id, owner: run.owner }).sort({ order: 1 }).lean();
    // Translations of topics that no longer exist (regeneration) are removed.
    await TopicTranslation.deleteMany(filters.staleTranslations(subject._id, topics.map((t) => t._id)));
    const { settings, items, fallback } = await planWork(subject, topics, language);
    const total = items.translate.length + items.glossary.length + items.simple.length;
    await updateRun(run, { total, done: 0, failed: 0, language });
    if (!settings.translate && !settings.simple) {
      await finish('completed', 'Local AI is turned off for this subject.');
      return;
    }
    if (!total) {
      await finish('completed', 'Everything is up to date.');
      return;
    }

    let done = 0;
    let failed = 0;
    let timeouts = 0;
    const counts = { translate: 0, glossary: 0, simple: 0 };
    for (const phase of ['translate', 'glossary', 'simple']) {
      const list = items[phase];
      for (let i = 0; i < list.length; i += 1) {
        const reason = await stopReason(run);
        if (reason) {
          if (reason.status === 'cancelled' && reason.note) await finish('cancelled', reason.note, { done, failed });
          return; // skipped by the student (status already set) or subject gone
        }
        await updateRun(run, { phase, step: PHASE_TEXT[phase](i + 1, list.length), done, failed });
        try {
          await runItem(phase, list[i], { ...run, language, sourceLanguage: fallback }, controller.signal);
          counts[phase] += 1;
          timeouts = 0;
        } catch (err) {
          if (controller.signal.aborted) return;
          failed += 1;
          logger.warn('Local-AI enhancement item failed', { phase, error: String(rootCause(err)?.message || err?.message).slice(0, 200) });
          if (isUnavailableError(err)) {
            invalidateLocalAiStatus();
            const now = await getLocalAiStatus({ force: true });
            if (!now.ready) {
              const kept = counts.translate + counts.glossary + counts.simple;
              await finish(kept ? 'partial' : 'failed', `${notReadyMessage(now)} Finished topics are kept.`, { done, failed });
              return;
            }
          }
          timeouts = isTimeoutError(err) ? timeouts + 1 : 0;
          if (timeouts >= MAX_TIMEOUTS_IN_A_ROW) {
            const kept = counts.translate + counts.glossary + counts.simple;
            await finish(kept ? 'partial' : 'failed', 'The local AI does not answer in time (too slow for this computer, or stuck). Finished topics are kept; restart Ollama or use a smaller model, then press "Translate now".', { done, failed });
            return;
          }
        }
        done += 1;
      }
    }
    const summary = [
      counts.translate && `${counts.translate} topic${counts.translate === 1 ? '' : 's'} translated into ${languageName(language)}`,
      counts.glossary && `${counts.glossary} glossar${counts.glossary === 1 ? 'y' : 'ies'} translated`,
      counts.simple && `${counts.simple} simple explanation${counts.simple === 1 ? '' : 's'} written`,
    ]
      .filter(Boolean)
      .join(', ');
    if (!failed) await finish('completed', `${summary}.`, { done, failed });
    else {
      const note = `${failed} of ${total} step${total === 1 ? '' : 's'} failed (the local AI gave unusable answers)${summary ? `; ${summary}` : ''}. Press "Translate now" to retry them.`;
      await finish(failed === total ? 'failed' : 'partial', note, { done, failed });
    }
  } finally {
    controllers.delete(String(runId));
  }
}

// ---------------------------------------------------------------------------
// Entry points
// ---------------------------------------------------------------------------

/**
 * Called by the generation pipeline when a new pack is saved. Never throws, never waits for the
 * local AI: queues a run (or records that it was skipped) and returns what to tell the student.
 * @returns {Promise<{ enhancement: 'queued'|'skipped'|'off', enhancementNote?: string }>}
 */
export async function scheduleEnhancementAfterGeneration({ ownerId, subjectId, jobId }) {
  if (!isEnhancementEnabled()) return { enhancement: 'off' };
  try {
    const subject = await Subject.findOne({ _id: subjectId, owner: ownerId }).lean();
    if (!subject) return { enhancement: 'off' };
    const settings = settingsOf(subject);
    if (!settings.translate && !settings.simple) return { enhancement: 'off' };
    const language = normalizeLanguage(subject.language);
    const status = await getLocalAiStatus({ timeoutMs: 2000 });
    if (!status.ready) {
      const note = `Local AI enhancement skipped: ${notReadyMessage(status)}`;
      await recordSkipped({ ownerId, subjectId, jobId, trigger: 'generation', language, note });
      return { enhancement: 'skipped', enhancementNote: note.slice(0, 1000) };
    }
    await queueRun({ ownerId, subjectId, jobId, trigger: 'generation', language });
    wake();
    return { enhancement: 'queued', enhancementNote: 'Translating and explaining with the local AI in the background.' };
  } catch (err) {
    logger.warn('Could not schedule the local-AI enhancement', { error: err.message });
    return { enhancement: 'skipped', enhancementNote: 'Local AI enhancement could not be started.' };
  }
}

const loadOwnedSubject = async (userId, subjectId) => {
  const subject = await Subject.findOne({ _id: subjectId, owner: userId }).lean();
  if (!subject) throw ApiError.notFound('Subject not found');
  return subject;
};

/** GET /subjects/:id/local-ai — settings, availability and the latest run (polled by the client). */
export async function getSubjectLocalAi(userId, subjectId) {
  const subject = await loadOwnedSubject(userId, subjectId);
  const run = await AiEnhancement.findOne({ subject: subject._id, owner: userId }).lean();
  const enabled = isEnhancementEnabled();
  const status = enabled ? await getLocalAiStatus({ timeoutMs: 1500 }) : null;
  return {
    enabled,
    state: status?.state ?? 'off',
    model: modelFor('smart'),
    language: normalizeLanguage(subject.language),
    languageName: languageName(subject.language),
    settings: settingsOf(subject),
    run: publicRun(run),
  };
}

/** PATCH /subjects/:id/local-ai — per-subject switches. */
export async function updateSubjectLocalAi(userId, subjectId, changes) {
  const set = {};
  if (typeof changes.translate === 'boolean') set['localAi.translate'] = changes.translate;
  if (typeof changes.simple === 'boolean') set['localAi.simple'] = changes.simple;
  const subject = await Subject.findOneAndUpdate({ _id: subjectId, owner: userId }, { $set: set }, { returnDocument: 'after' }).lean();
  if (!subject) throw ApiError.notFound('Subject not found');
  return settingsOf(subject);
}

/** POST /subjects/:id/local-ai/run — "Translate now" (also continues an interrupted/skipped run). */
export async function requestEnhancement(userId, subjectId) {
  const subject = await loadOwnedSubject(userId, subjectId);
  if (!isEnhancementEnabled()) {
    throw new ApiError(409, 'Local AI is off on this server. Set AI_MODE=hybrid in server/.env and restart PrepMate.', 'LOCAL_AI_OFF');
  }
  if (await Job.exists(filters.activeJob(subject._id))) {
    throw new ApiError(409, 'Your study pack is being generated. The local AI starts automatically when it is ready.', 'JOB_IN_PROGRESS');
  }
  if (!(await Topic.exists({ subject: subject._id, owner: userId }))) {
    throw new ApiError(409, 'Generate your study pack first.', 'NO_TOPICS');
  }
  const status = await getLocalAiStatus({ force: true });
  if (!status.ready) throw new ApiError(409, notReadyMessage(status), 'LOCAL_AI_NOT_READY', { state: status.state });
  const run = await queueRun({ ownerId: subject.owner, subjectId: subject._id, trigger: 'manual', language: normalizeLanguage(subject.language) });
  if (!run) {
    const current = await AiEnhancement.findOne({ subject: subject._id }).lean();
    throw new ApiError(409, 'The local AI is already working on this subject.', 'ENHANCEMENT_RUNNING', { run: publicRun(current) });
  }
  wake();
  return publicRun(run);
}

/** POST /subjects/:id/local-ai/skip — stop the current run; what is finished is kept. */
export async function skipEnhancement(userId, subjectId) {
  const subject = await loadOwnedSubject(userId, subjectId);
  const run = await AiEnhancement.findOneAndUpdate(
    filters.active({ subject: subject._id, owner: userId }),
    { $set: { status: 'cancelled', step: '', phase: null, finishedAt: new Date(), note: 'Skipped. Finished topics are kept; press "Translate now" to continue later.' } },
    { returnDocument: 'after' },
  ).lean();
  if (run) abortRun(run._id);
  return publicRun(run ?? (await AiEnhancement.findOne({ subject: subject._id, owner: userId }).lean()));
}

/**
 * GET /subjects/:id/translations — what the local AI wrote, per topic, with `stale` flags when the
 * topic changed after it was written (the student edited it or regenerated the notes).
 */
export async function listTranslations(userId, subjectId) {
  const subject = await loadOwnedSubject(userId, subjectId);
  const language = normalizeLanguage(subject.language);
  const [topics, docs] = await Promise.all([
    Topic.find({ subject: subject._id, owner: userId }).lean(),
    TopicTranslation.find({ subject: subject._id, owner: userId, language }).lean(),
  ]);
  const byId = new Map(topics.map((t) => [String(t._id), t]));
  const translations = docs
    .filter((doc) => byId.has(String(doc.topic)))
    .map((doc) => {
      const hashes = topicHashes(byId.get(String(doc.topic)), language);
      const has = { text: Boolean(doc.hashes?.text), terms: Boolean(doc.hashes?.terms), simple: Boolean(doc.hashes?.simple) };
      return {
        id: String(doc._id),
        topicId: String(doc.topic),
        language: doc.language,
        sourceLanguage: doc.sourceLanguage,
        title: has.text ? doc.title : '',
        summary: has.text ? doc.summary : '',
        explanation: has.text ? doc.explanation : '',
        keyPoints: has.text ? doc.keyPoints : [],
        keyTerms: has.terms ? doc.keyTerms : [],
        simple: has.simple ? doc.simple : [],
        has,
        stale: {
          text: has.text && doc.hashes.text !== hashes.text,
          terms: has.terms && doc.hashes.terms !== hashes.terms,
          simple: has.simple && doc.hashes.simple !== hashes.simple,
        },
        model: doc.model,
        updatedAt: doc.updatedAt,
      };
    });
  return { language, languageName: languageName(language), translations };
}
