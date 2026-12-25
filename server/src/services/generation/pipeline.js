import mongoose from 'mongoose';
import pLimit from 'p-limit';
import { env } from '../../config/env.js';
import { Job, JOB_PARTS, Material, PlanProgress, Question, StudyPlan, Subject, Topic } from '../../models/index.js';
import { ApiError } from '../../utils/ApiError.js';
import { logger } from '../../utils/logger.js';
import { generateJSON } from '../ai/index.js';
import { buildCorpus, chunkText } from '../ai/chunker.js';
import {
  buildExtractOutlinePrompt,
  buildMergeTopicsPrompt,
  buildTopicNotesPrompt,
  buildTopicQuestionsPrompt,
} from '../ai/prompts.js';
import { reschedulePlan, studyRhythm } from './reschedule.js';
import { buildStudyPlan } from './studyPlan.js';
import { generateLocalPack } from '../local/index.js';
import { matchTopics, planTopicMerge } from '../notes/merge.js';
import { localToday } from '../progress/time.js';
import { planVersionOf, ticksFor } from '../planProgress.service.js';
import { relinkTopicNotes, topicIdsWithNotes } from '../notes.service.js';
import { relinkCopiedQuestions } from '../groups/copy.service.js';
import { addFirstQuestions } from '../recall.service.js';
import { scheduleEnhancementAfterGeneration } from '../localAi/enhancement.service.js';

/** Upper bound on chunks analysed per job (cost control). ~40 × 12k chars ≈ 480k characters. */
export const MAX_CHUNKS = 40;
const PROGRESS_WRITE_INTERVAL_MS = 1000;
const QUESTION_EXCERPT_FACTOR = 2;
const NOTES_EXCERPT_FACTOR = 3;

/**
 * Query filters used by the pipeline. Operator objects are wrapped in mongoose.trusted() because
 * the app enables `sanitizeFilter`, which would otherwise turn them into $eq comparisons.
 */
export const filters = {
  // Exam-question lists (role 'exam_questions') never become topics; old documents have no role.
  readyMaterials: (subjectId, ownerId) => ({
    subject: subjectId,
    owner: ownerId,
    status: 'ready',
    role: mongoose.trusted({ $ne: 'exam_questions' }),
  }),
  byIds: (ids) => ({ _id: mongoose.trusted({ $in: ids }) }),
  staleTopics: (subjectId, keepIds) => ({ subject: subjectId, _id: mongoose.trusted({ $nin: keepIds }) }),
  // Questions copied from a group's shared set (W3 #13, `origin`) are the student's own: never replaced.
  staleQuestions: (subjectId, keepIds) => ({
    subject: subjectId,
    _id: mongoose.trusted({ $nin: keepIds }),
    'origin.kind': mongoose.trusted({ $ne: 'shared_set' }),
  }),
  questionsOfTopic: (subjectId, topicId) => ({ subject: subjectId, topic: topicId }),
};

export const normalizeParts = (parts) => {
  const list = Array.isArray(parts) && parts.length ? parts : JOB_PARTS;
  const set = new Set(list.filter((p) => JOB_PARTS.includes(p)));
  if (!set.size) JOB_PARTS.forEach((p) => set.add(p));
  return { notes: set.has('notes'), questions: set.has('questions'), plan: set.has('plan') };
};

// ---------------------------------------------------------------------------
// Progress
// ---------------------------------------------------------------------------

const clipStep = (s) => (s.length > 300 ? `${s.slice(0, 299)}…` : s);

/** Monotonic, throttled progress writer. Writes are serialised so they never land out of order. */
const createReporter = (jobId, phaseWeights) => {
  const total = Object.values(phaseWeights).reduce((a, b) => a + b, 0) || 1;
  const starts = {};
  let acc = 0;
  for (const [name, weight] of Object.entries(phaseWeights)) {
    starts[name] = { start: (acc / total) * 99, span: (weight / total) * 99 };
    acc += weight;
  }
  let progress = 0;
  let step = '';
  let lastWrite = 0;
  let chain = Promise.resolve();

  const write = () => {
    const snapshot = { progress, step };
    chain = chain
      .then(() => Job.updateOne({ _id: jobId }, { $set: snapshot }))
      .catch((err) => logger.warn('Could not update job progress', { jobId: String(jobId), error: err.message }));
    return chain;
  };

  return {
    /** fraction: 0..1 within the phase. */
    async report(phase, fraction, message, { force = false } = {}) {
      const p = starts[phase] ?? { start: progress, span: 0 };
      const value = Math.round(p.start + p.span * Math.min(1, Math.max(0, fraction)));
      progress = Math.min(99, Math.max(progress, value));
      if (message) step = clipStep(message);
      const now = Date.now();
      if (!force && now - lastWrite < PROGRESS_WRITE_INTERVAL_MS) return;
      lastWrite = now;
      await write();
    },
    flush: () => chain,
  };
};

// ---------------------------------------------------------------------------
// Text helpers
// ---------------------------------------------------------------------------

const STOP = new Set('the and for with from that this into over under about their your what which how why are was were its'.split(' '));

const keywordsOf = (...texts) => [
  ...new Set(
    texts
      .join(' ')
      .toLowerCase()
      .match(/[\p{L}\p{N}]{3,}/gu)
      ?.filter((w) => !STOP.has(w))
      .map((w) => w.slice(0, 6)) ?? [],
  ),
];

const scoreText = (text, keywords) => {
  if (!keywords.length) return 0;
  const lower = text.toLowerCase();
  let score = 0;
  for (const k of keywords) if (lower.includes(k)) score += 1;
  return score;
};

/**
 * Shortens text to `limit` chars keeping the paragraphs most related to the keywords, in their
 * original order, with "[…]" where text was skipped.
 */
export const focusText = (text, keywords, limit) => {
  if (text.length <= limit) return text;
  const paragraphs = text.split(/\n\s*\n/);
  const ranked = paragraphs
    .map((p, i) => ({ p, i, score: scoreText(p, keywords) }))
    .sort((a, b) => b.score - a.score || a.i - b.i);
  const picked = [];
  let used = 0;
  for (const item of ranked) {
    const piece = item.p.length > limit ? item.p.slice(0, limit).replace(/\s+\S*$/, '') : item.p;
    if (used + piece.length + 7 > limit) continue;
    picked.push({ ...item, p: piece });
    used += piece.length + 7;
  }
  picked.sort((a, b) => a.i - b.i);
  return picked.map((x, k) => (k > 0 && x.i !== picked[k - 1].i + 1 ? `[…]\n\n${x.p}` : x.p)).join('\n\n');
};

const excerptsFor = (chunks, indexes, keywords, capChars) => {
  const selected = [...new Set(indexes)].map((i) => chunks[i]).filter(Boolean);
  if (!selected.length) return [];
  const per = Math.max(1000, Math.floor(capChars / selected.length));
  return selected.map((c) => ({
    chunkIndex: c.index,
    source: c.materialNames.join(', '),
    text: focusText(c.text, keywords, per),
  }));
};

/** Best matching chunk indexes for a topic, optionally restricted to some materials. */
const rankChunks = (chunks, keywords, { materialIds = [], max = 3 } = {}) => {
  const allowed = new Set(materialIds.map(String));
  const pool = allowed.size ? chunks.filter((c) => c.materialIds.some((id) => allowed.has(id))) : chunks;
  const source = pool.length ? pool : chunks;
  const ranked = source
    .map((c) => ({ index: c.index, score: scoreText(c.text, keywords) }))
    .sort((a, b) => b.score - a.score || a.index - b.index);
  const hits = ranked.filter((r) => r.score > 0).slice(0, max);
  return (hits.length ? hits : ranked.slice(0, 1)).map((r) => r.index);
};

const titleKey = (title) => String(title || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** Merge used when the merge_topics AI call fails: dedupe outline topics by title. */
export const fallbackMerge = (outlines, maxTopics) => {
  const byKey = new Map();
  for (const outline of outlines) {
    for (const t of outline.topics) {
      const key = titleKey(t.title);
      if (!key) continue;
      const existing = byKey.get(key);
      if (existing) {
        if (!existing.chunkIndexes.includes(outline.chunkIndex)) existing.chunkIndexes.push(outline.chunkIndex);
      } else {
        byKey.set(key, {
          title: t.title,
          description: t.points?.[0] || '',
          chunkIndexes: [outline.chunkIndex],
          emphasis: t.emphasis || 'medium',
        });
      }
    }
  }
  const all = [...byKey.values()];
  if (all.length <= maxTopics) return all;
  // Keep emphasised topics first when trimming, but preserve course order in the result.
  const keep = new Set(
    all
      .map((t, i) => ({ i, rank: t.emphasis === 'high' ? 0 : t.emphasis === 'medium' ? 1 : 2 }))
      .sort((a, b) => a.rank - b.rank || a.i - b.i)
      .slice(0, maxTopics)
      .map((x) => x.i),
  );
  return all.filter((_, i) => keep.has(i));
};

const runLimited = async (items, worker) => {
  const limit = pLimit(Math.max(1, env.AI_CONCURRENCY));
  return Promise.all(items.map((item, i) => limit(() => worker(item, i))));
};

// ---------------------------------------------------------------------------
// Cancellation and materials
// ---------------------------------------------------------------------------

const CANCEL_CHECK_INTERVAL_MS = 2000;
export const subjectGoneError = () => new ApiError(404, 'This subject no longer exists.', 'NOT_FOUND');

/**
 * Detects that the job or its subject was deleted (subject or account deletion) while the job
 * runs, so no more AI calls are spent and nothing is written for data that no longer exists.
 * `shouldStop()` is throttled (shared in-flight query) for use before each AI call;
 * `assertActive()` always queries and throws 404 NOT_FOUND when the job or subject is gone.
 */
export const createCancellationCheck = (jobId, subjectId, ownerId) => {
  let cancelled = false;
  let lastCheck = 0;
  let inFlight = null;
  const query = async () => {
    const [jobExists, subjectExists] = await Promise.all([
      Job.exists({ _id: jobId }),
      Subject.exists({ _id: subjectId, owner: ownerId }),
    ]);
    if (!jobExists || !subjectExists) cancelled = true;
    lastCheck = Date.now();
    return cancelled;
  };
  const check = () => {
    inFlight ??= query().finally(() => {
      inFlight = null;
    });
    return inFlight;
  };
  return {
    async shouldStop() {
      if (cancelled) return true;
      if (Date.now() - lastCheck < CANCEL_CHECK_INTERVAL_MS) return false;
      return check();
    },
    async assertActive() {
      if (cancelled || (await check())) throw subjectGoneError();
    },
  };
};

/**
 * Loads ready materials in upload order, fetching texts one at a time and stopping once
 * `maxChars` characters are collected (later materials' texts are never loaded).
 * @returns {Promise<{ materials: Array<{ id, originalName, text }>, total: number, skipped: number }>}
 */
export const loadMaterialTexts = async (subjectId, ownerId, maxChars) => {
  const list = await Material.find(filters.readyMaterials(subjectId, ownerId))
    .select({ _id: 1, originalName: 1 })
    .sort({ createdAt: 1, _id: 1 })
    .lean();
  const materials = [];
  let chars = 0;
  for (const item of list) {
    if (chars >= maxChars) break;
    const doc = await Material.findOne({ _id: item._id, owner: ownerId }).select('+text').lean();
    if (!doc?.text) continue;
    materials.push({ id: doc._id, originalName: doc.originalName, text: doc.text });
    chars += doc.text.length;
  }
  return { materials, total: list.length, skipped: list.length - materials.length };
};

/**
 * AI path: outline → merge → notes → questions with the configured AI provider (generateJSON).
 * @returns {Promise<{ reporter, workingTopics, newTopicDocs, newQuestionDocs, replaceQuestions }>}
 */
const produceWithAI = async (ctx) => {
  const { jobId, ownerId, parts, subject, cancellation, language, existingTopics, generateTopics, needMaterials, warnings } = ctx;
  const reporter = createReporter(jobId, {
    prepare: 3,
    ...(generateTopics ? { outline: 30, merge: 5, notes: 32 } : {}),
    ...(parts.questions ? { questions: 25 } : {}),
    save: 5,
  });

  await reporter.report('prepare', 0, 'Preparing your materials', { force: true });

  // --- Materials → chunks -------------------------------------------------
  let chunks = [];
  if (needMaterials) {
    // Memory: only as much text as can be analysed is loaded (MAX_CHUNKS × AI_CHUNK_CHARS).
    const { materials, total, skipped } = await loadMaterialTexts(subject._id, ownerId, MAX_CHUNKS * env.AI_CHUNK_CHARS);
    if (!total) {
      throw new ApiError(400, 'Upload at least one readable material before generating.', 'NO_MATERIALS');
    }
    const corpus = buildCorpus(materials);
    chunks = chunkText(corpus, env.AI_CHUNK_CHARS);
    if (!chunks.length) throw new ApiError(400, 'Your materials do not contain readable text.', 'NO_MATERIALS');
    if (chunks.length > MAX_CHUNKS || skipped > 0) {
      warnings.push(`Your materials are very long; only the first ${MAX_CHUNKS} parts were analysed.`);
      chunks = chunks.slice(0, MAX_CHUNKS);
    }
  }
  await reporter.report('prepare', 1, `Found ${chunks.length} section${chunks.length === 1 ? '' : 's'} of text`);

  // --- Topics + notes -----------------------------------------------------
  let workingTopics = existingTopics;
  let newTopicDocs = [];
  let notesOk = 0;

  if (generateTopics) {
    let done = 0;
    const outlineResults = await runLimited(chunks, async (chunk) => {
      if (await cancellation.shouldStop()) return null;
      try {
        const out = await generateJSON(
          buildExtractOutlinePrompt({ subjectName: subject.name, chunk, totalChunks: chunks.length }),
        );
        return { chunkIndex: chunk.index, topics: out.topics };
      } catch (err) {
        logger.warn('Outline extraction failed for a chunk', { jobId: String(jobId), chunk: chunk.index, error: err.message });
        return null;
      } finally {
        done += 1;
        await reporter.report('outline', done / chunks.length, `Reading your materials (${done}/${chunks.length})`);
      }
    });
    await cancellation.assertActive();
    const outlines = outlineResults.filter(Boolean).filter((o) => o.topics.length);
    if (!outlineResults.some(Boolean)) {
      throw new ApiError(502, 'The AI service could not read your materials. Please try again in a few minutes.', 'AI_PROVIDER_ERROR');
    }
    if (outlineResults.some((o) => !o)) warnings.push('Some parts of your materials could not be analysed.');
    if (!outlines.length) {
      throw new ApiError(422, 'No study topics were found in your materials. Check that the files contain course content.', 'NO_TOPICS');
    }

    await reporter.report('merge', 0, 'Organising topics', { force: true });
    const outlineTopicCount = outlines.reduce((n, o) => n + o.topics.length, 0);
    let drafts;
    if (outlines.length === 1 && outlineTopicCount <= env.AI_MAX_TOPICS) {
      drafts = outlines[0].topics.map((t) => ({
        title: t.title,
        description: t.points[0] || '',
        chunkIndexes: [outlines[0].chunkIndex],
        emphasis: t.emphasis,
      }));
    } else {
      await cancellation.assertActive();
      try {
        const merged = await generateJSON(
          buildMergeTopicsPrompt({ subjectName: subject.name, outlines, maxTopics: env.AI_MAX_TOPICS }),
        );
        drafts = merged.topics.slice(0, env.AI_MAX_TOPICS);
      } catch (err) {
        logger.warn('Topic merge failed, using fallback merge', { jobId: String(jobId), error: err.message });
        drafts = fallbackMerge(outlines, env.AI_MAX_TOPICS);
      }
    }
    for (const draft of drafts) {
      const valid = draft.chunkIndexes.filter((i) => Number.isInteger(i) && i >= 0 && i < chunks.length);
      draft.keywords = keywordsOf(draft.title, draft.description);
      draft.chunkIndexes = valid.length ? valid : rankChunks(chunks, draft.keywords, { max: 2 });
    }
    await cancellation.assertActive();
    await reporter.report('merge', 1, `Found ${drafts.length} topics`, { force: true });

    done = 0;
    const failedNotes = [];
    await runLimited(drafts, async (draft) => {
      if (await cancellation.shouldStop()) {
        draft.notes = null;
        return;
      }
      const excerpts = excerptsFor(chunks, draft.chunkIndexes, draft.keywords, NOTES_EXCERPT_FACTOR * env.AI_CHUNK_CHARS);
      try {
        draft.notes = await generateJSON(
          buildTopicNotesPrompt({ subjectName: subject.name, topic: draft, excerpts, language }),
        );
        notesOk += 1;
      } catch (err) {
        draft.notes = null;
        failedNotes.push(draft.title);
        logger.warn('Notes generation failed for a topic', { jobId: String(jobId), topic: draft.title, error: err.message });
      } finally {
        done += 1;
        await reporter.report('notes', done / drafts.length, `Writing study notes (${done}/${drafts.length}): ${draft.title}`);
      }
    });
    await cancellation.assertActive();
    if (failedNotes.length) warnings.push(`Notes could not be written for ${failedNotes.length} topic(s).`);

    newTopicDocs = drafts.map((draft, order) => {
      const notes = draft.notes;
      const materialIds = [...new Set(draft.chunkIndexes.flatMap((i) => chunks[i]?.materialIds ?? []))];
      return {
        _id: new mongoose.Types.ObjectId(),
        owner: ownerId,
        subject: subject._id,
        order,
        title: draft.title,
        summary: notes?.summary || draft.description || '',
        explanation: notes?.explanation || '',
        keyPoints: notes?.keyPoints || [],
        keyTerms: notes?.keyTerms || [],
        examples: notes?.examples || [],
        isSupplementary: notes?.isSupplementary || false,
        missingInfo: notes
          ? notes.missingInfo
          : 'Notes for this topic could not be generated this time. Please run the generation again.',
        sourceMaterials: materialIds.filter((id) => mongoose.isValidObjectId(id)),
        _chunkIndexes: draft.chunkIndexes,
        _keywords: draft.keywords,
      };
    });
    workingTopics = newTopicDocs;
  }

  // --- Questions ----------------------------------------------------------
  let newQuestionDocs = [];
  let questionsOk = 0;
  if (parts.questions && workingTopics.length) {
    let done = 0;
    const failed = [];
    const perTopic = await runLimited(workingTopics, async (topic) => {
      if (await cancellation.shouldStop()) return [];
      const keywords = topic._keywords || keywordsOf(topic.title, topic.summary, (topic.keyTerms || []).map((t) => t.term).join(' '));
      const indexes =
        topic._chunkIndexes ||
        rankChunks(chunks, keywords, { materialIds: (topic.sourceMaterials || []).map(String), max: 3 });
      const excerpts = excerptsFor(chunks, indexes, keywords, QUESTION_EXCERPT_FACTOR * env.AI_CHUNK_CHARS);
      try {
        const out = await generateJSON(
          buildTopicQuestionsPrompt({
            subjectName: subject.name,
            topic: { title: topic.title, description: topic.summary },
            notes: { keyPoints: topic.keyPoints, keyTerms: topic.keyTerms },
            excerpts,
            language,
          }),
        );
        questionsOk += 1;
        return out.questions.map((q) => ({
          _id: new mongoose.Types.ObjectId(),
          owner: ownerId,
          subject: subject._id,
          topic: topic._id,
          type: q.type,
          prompt: q.prompt,
          options: q.options,
          correctOptionIndex: q.correctOptionIndex,
          modelAnswer: q.modelAnswer,
          explanation: q.explanation,
          difficulty: q.difficulty,
          likelihood: q.likelihood,
        }));
      } catch (err) {
        failed.push(topic.title);
        logger.warn('Question generation failed for a topic', { jobId: String(jobId), topic: topic.title, error: err.message });
        return [];
      } finally {
        done += 1;
        await reporter.report('questions', done / workingTopics.length, `Writing practice questions (${done}/${workingTopics.length})`);
      }
    });
    await cancellation.assertActive();
    newQuestionDocs = perTopic.flat();
    if (failed.length) warnings.push(`Questions could not be written for ${failed.length} topic(s).`);
  }

  // --- Decide whether anything useful was produced -------------------------
  if (generateTopics && notesOk === 0 && (!parts.questions || questionsOk === 0)) {
    throw new ApiError(502, 'The AI service could not write your study notes. Please try again in a few minutes.', 'AI_PROVIDER_ERROR');
  }
  if (!generateTopics && parts.questions && questionsOk === 0 && !parts.plan) {
    throw new ApiError(502, 'The AI service could not write practice questions. Please try again in a few minutes.', 'AI_PROVIDER_ERROR');
  }
  const replaceQuestions = parts.questions && questionsOk > 0;
  return { reporter, workingTopics, newTopicDocs, newQuestionDocs, replaceQuestions };
};

/**
 * Local path: the free engine (services/local) builds topics and questions from the materials
 * in a worker thread. No AI service is called; the rest of the pipeline is shared.
 * @returns {Promise<{ reporter, workingTopics, newTopicDocs, newQuestionDocs, replaceQuestions }>}
 */
const produceWithLocalEngine = async (ctx) => {
  const { jobId, ownerId, parts, subject, cancellation, language, existingTopics, generateTopics, needMaterials, warnings } = ctx;
  // Notes made again after a new file: its topics need questions too (runGeneration keeps only those).
  const makeQuestions = parts.questions || (generateTopics && existingTopics.length > 0);
  const reporter = createReporter(jobId, {
    prepare: 3,
    structure: 7,
    topics: 10,
    ...(generateTopics ? { notes: 35 } : {}),
    ...(makeQuestions ? { questions: 40 } : {}),
    save: 5,
  });
  await reporter.report('prepare', 0, 'Reading your materials', { force: true });

  let workingTopics = existingTopics;
  let newTopicDocs = [];
  let newQuestionDocs = [];
  if (!needMaterials) return { reporter, workingTopics, newTopicDocs, newQuestionDocs, replaceQuestions: false };

  const { materials, total, skipped } = await loadMaterialTexts(subject._id, ownerId, MAX_CHUNKS * env.AI_CHUNK_CHARS);
  if (!total) throw new ApiError(400, 'Upload at least one readable material before generating.', 'NO_MATERIALS');
  if (!materials.some((m) => m.text && m.text.trim())) throw new ApiError(400, 'Your materials do not contain readable text.', 'NO_MATERIALS');
  if (skipped > 0) warnings.push('Your materials are very long; only the first part of them was analysed.');
  await reporter.report('prepare', 1, 'Reading your materials', { force: true });
  await cancellation.assertActive();

  const steps = {
    structure: 'Reading your materials',
    topics: 'Finding topics',
    notes: 'Writing study notes',
    questions: 'Creating practice questions',
  };
  const pack = await generateLocalPack({
    materials,
    language,
    parts: { notes: generateTopics, questions: makeQuestions },
    maxTopics: env.AI_MAX_TOPICS,
    existingTopics: generateTopics ? null : existingTopics,
    onProgress: (phase, fraction) => {
      reporter.report(phase, fraction, steps[phase]).catch(() => {});
    },
    shouldStop: () => cancellation.shouldStop(),
    stopError: subjectGoneError,
  });
  await cancellation.assertActive();

  if (generateTopics) {
    if (!pack.topics.length) {
      throw new ApiError(422, 'No study topics were found in your materials. Check that the files contain course content.', 'NO_TOPICS');
    }
    newTopicDocs = pack.topics.map((topic, order) => ({
      _id: new mongoose.Types.ObjectId(),
      owner: ownerId,
      subject: subject._id,
      order,
      title: topic.title,
      summary: topic.summary,
      explanation: topic.explanation,
      keyPoints: topic.keyPoints,
      keyTerms: topic.keyTerms,
      examples: topic.examples,
      isSupplementary: false,
      missingInfo: topic.missingInfo,
      sourceMaterials: topic.sourceMaterials.filter((id) => mongoose.isValidObjectId(id)),
      sources: topic.sources,
    }));
    workingTopics = newTopicDocs;
  }

  let replaceQuestions = false;
  if (makeQuestions) {
    const topicIdAt = (i) => {
      if (generateTopics) return newTopicDocs[i]?._id;
      const existingId = pack.existingIds?.[i];
      return workingTopics.find((t) => String(t._id) === String(existingId))?._id ?? workingTopics[i]?._id;
    };
    newQuestionDocs = pack.questionsByTopicIndex.flatMap((questions, i) =>
      questions.map((q) => ({
        _id: new mongoose.Types.ObjectId(),
        owner: ownerId,
        subject: subject._id,
        topic: topicIdAt(i) ?? null,
        type: q.type,
        prompt: q.prompt,
        options: q.options,
        correctOptionIndex: q.correctOptionIndex,
        modelAnswer: q.modelAnswer,
        explanation: q.explanation,
        difficulty: q.difficulty,
        likelihood: q.likelihood,
      })),
    );
  }
  if (parts.questions) {
    const empty = pack.questionsByTopicIndex.filter((q) => !q.length).length;
    if (empty && newQuestionDocs.length) warnings.push(`Some topics (${empty}) have too little text for practice questions.`);
    replaceQuestions = newQuestionDocs.length > 0;
    if (!replaceQuestions) {
      if (!generateTopics && !parts.plan) {
        throw new ApiError(422, 'Your materials do not contain enough text to create practice questions.', 'NO_QUESTIONS');
      }
      warnings.push('Your materials do not contain enough text to create practice questions.');
    }
  }
  return { reporter, workingTopics, newTopicDocs, newQuestionDocs, replaceQuestions };
};

// ---------------------------------------------------------------------------
// Pipeline
// ---------------------------------------------------------------------------

/** Writes merged content into re-used topics ("Keep my edits"); undefined values are unset. */
const applyTopicUpdates = (updates, ownerId) =>
  Promise.all(
    updates.map(({ _id, set }) => {
      const $set = {};
      const $unset = {};
      for (const [key, value] of Object.entries(set)) {
        if (key === '_id' || key === 'owner' || key === 'subject') continue;
        if (value === undefined) $unset[key] = 1;
        else $set[key] = value;
      }
      return Topic.updateOne({ _id, owner: ownerId }, Object.keys($unset).length ? { $set, $unset } : { $set });
    }),
  );

/**
 * Generates the exam-prep pack for job.subject and replaces the requested parts.
 * Updates job.progress/step while running and job.result at the end (status is set by the queue).
 * @returns {Promise<{ topics: number, questions: number, planDays: number, warnings: string[] }>}
 */
export async function runGeneration(job) {
  const jobId = job._id ?? job.id;
  const ownerId = job.owner;
  const parts = normalizeParts(job.parts);

  const subject = await Subject.findOne({ _id: job.subject, owner: ownerId }).lean();
  if (!subject) throw subjectGoneError();
  const cancellation = createCancellationCheck(jobId, subject._id, ownerId);
  const language = subject.language || 'en';

  const existingTopics = await Topic.find({ subject: subject._id, owner: ownerId }).sort({ order: 1 }).lean();
  const generateTopics = parts.notes || existingTopics.length === 0;
  const needMaterials = generateTopics || parts.questions;
  const existingPlan = await StudyPlan.findOne({ subject: subject._id, owner: ownerId }).lean();
  const buildPlan = parts.plan || (generateTopics && Boolean(existingPlan));

  const warnings = [];
  const ctx = { jobId, ownerId, parts, subject, cancellation, language, existingTopics, generateTopics, needMaterials, warnings };
  const produced = env.AI_PROVIDER === 'local' ? await produceWithLocalEngine(ctx) : await produceWithAI(ctx);
  const { reporter, newTopicDocs, replaceQuestions } = produced;
  let { workingTopics, newQuestionDocs } = produced;

  // --- Notes editing (feature #5): "Keep my edits" re-uses matched topics' ids and edits ------
  let merge = null;
  if (generateTopics && existingTopics.length && job.keepEdits !== false) {
    const topicsWithNotes = await topicIdsWithNotes(ownerId, subject._id);
    merge = planTopicMerge({ existingTopics, newTopics: newTopicDocs, topicsWithNotes });
    for (const q of newQuestionDocs) if (q.topic) q.topic = merge.idMap.get(String(q.topic)) ?? q.topic;
    workingTopics = merge.finalTopics;
  }
  // Old topic → the same topic in the new notes. Topics the subject did not have before are the only ones that get questions
  // when just the notes are made again: the others keep theirs.
  const matched = generateTopics ? matchTopics(existingTopics, workingTopics) : new Map();
  const topicNow = new Map([...matched].map(([now, before]) => [String(existingTopics[before]._id), workingTopics[now]._id]));
  const addedTopics = generateTopics ? workingTopics.filter((_, index) => !matched.has(index)) : [];
  if (!replaceQuestions) {
    const added = new Set(addedTopics.map((topic) => String(topic._id)));
    newQuestionDocs = newQuestionDocs.filter((question) => added.has(String(question.topic)));
  }

  // --- Study plan ---------------------------------------------------------
  await reporter.report('save', 0, 'Building your study plan', { force: true });
  let planDoc = null;
  let planTicks = null;
  if (buildPlan) {
    const counts = new Map();
    for (const q of newQuestionDocs) counts.set(String(q.topic), (counts.get(String(q.topic)) || 0) + 1);
    if (!replaceQuestions) {
      const existing = await Question.find({ subject: subject._id, owner: ownerId }).select('topic').lean();
      for (const q of existing) {
        if (!q.topic) continue;
        const topic = String(topicNow.get(String(q.topic)) ?? q.topic);
        counts.set(topic, (counts.get(topic) || 0) + 1);
      }
    }
    const planned = await StudyPlan.distinct('subject', { owner: ownerId });
    const others = planned.filter((id) => String(id) !== String(subject._id)).length;
    const every = studyRhythm(others + 1);
    const spread = { every, offset: others % every };
    const topics = workingTopics.map((t) => ({ ...t, questionCount: counts.get(String(t._id)) || 0 }));
    const today = localToday(new Date(), job.tz);
    let plan;
    if (existingPlan && !parts.plan) {
      // Nobody asked for a new plan: what is ticked stays, only the days ahead are planned again.
      const progress = await PlanProgress.findOne({ owner: ownerId, subject: subject._id }).lean();
      const ticks = ticksFor(existingPlan, progress);
      const days = existingPlan.days.map((day) => ({ ...day, topics: (day.topics ?? []).map((id) => topicNow.get(String(id)) ?? id) }));
      plan = reschedulePlan({ plan: { ...existingPlan, days }, ticks, topics, examDate: subject.examDate, todayKey: today.toISOString().slice(0, 10), ...spread });
      planTicks = plan.done;
    } else {
      plan = buildStudyPlan({ spread, topics, examDate: subject.examDate, today });
    }
    planDoc = { owner: ownerId, examDate: plan.examDate, days: plan.days, tips: plan.tips, generatedAt: new Date(), rescheduledAt: null, movedTasks: 0 };
  }

  // --- Persist: insert new data first, then remove the old ----------------
  await reporter.report('save', 0.5, 'Saving your exam-prep pack', { force: true });
  const topicDocsToInsert = (merge ? merge.inserts : newTopicDocs).map(({ _chunkIndexes, _keywords, ...doc }) => doc);
  const insertedTopicIds = [];
  const insertedQuestionIds = [];
  let planWritten = false;
  const removeWrittenData = ({ includePlan }) =>
    Promise.allSettled([
      insertedTopicIds.length ? Topic.deleteMany(filters.byIds(insertedTopicIds)) : null,
      insertedQuestionIds.length ? Question.deleteMany(filters.byIds(insertedQuestionIds)) : null,
      includePlan && planWritten ? StudyPlan.deleteMany({ subject: subject._id, owner: ownerId }) : null,
    ]);

  await cancellation.assertActive();
  try {
    if (generateTopics) {
      await Topic.insertMany(topicDocsToInsert);
      insertedTopicIds.push(...topicDocsToInsert.map((t) => t._id));
    }
    if (newQuestionDocs.length) {
      await Question.insertMany(newQuestionDocs);
      insertedQuestionIds.push(...newQuestionDocs.map((q) => q._id));
    }
    if (planDoc) {
      planWritten = true;
      await StudyPlan.findOneAndUpdate(
        { subject: subject._id },
        { $set: planDoc },
        { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true, runValidators: true },
      );
      if (planTicks) {
        await PlanProgress.updateOne({ owner: ownerId, subject: subject._id }, { $set: { planVersion: planVersionOf(planDoc), done: planTicks } }, { upsert: true });
      }
    }
  } catch (err) {
    await removeWrittenData({ includePlan: false });
    throw err;
  }

  // The subject (or account) may have been deleted while we were writing: its cascade could have
  // run before our inserts landed, so remove what this job wrote instead of leaving orphans.
  try {
    await cancellation.assertActive();
  } catch (err) {
    await removeWrittenData({ includePlan: true });
    throw err;
  }

  if (generateTopics) {
    const keptTopicIds = merge ? merge.updates.map((u) => u._id) : [];
    if (merge) await applyTopicUpdates(merge.updates, ownerId);
    await Topic.deleteMany(filters.staleTopics(subject._id, [...insertedTopicIds, ...keptTopicIds]));
    if (!replaceQuestions && existingTopics.length) {
      // Keep old questions usable: re-link them to the same topic in the new notes (or none).
      const kept = new Set(keptTopicIds.map(String));
      await Promise.all(
        existingTopics
          .filter((old) => !kept.has(String(old._id)))
          .map((old) =>
            Question.updateMany(filters.questionsOfTopic(subject._id, old._id), {
              $set: { topic: topicNow.get(String(old._id)) ?? null },
            }),
          ),
      );
    }
    // Personal notes and highlights follow their topic (by id, else by title) — feature #5.
    await relinkTopicNotes(ownerId, subject._id);
  }
  if (replaceQuestions) {
    await Question.deleteMany(filters.staleQuestions(subject._id, insertedQuestionIds));
  }
  // W3 (#13): copied shared-set questions follow their topic by title after the topics changed.
  if (generateTopics) await relinkCopiedQuestions(ownerId, subject._id);
  await Subject.updateOne({ _id: subject._id }, { $set: { lastGeneratedAt: new Date() } });
  if (!subject.lastGeneratedAt) await addFirstQuestions(ownerId, subject._id);
  else if (addedTopics.length) await addFirstQuestions(ownerId, subject._id, addedTopics.map((topic) => topic._id));

  const result = {
    topics: workingTopics.length,
    questions: newQuestionDocs.length,
    planDays: planDoc ? planDoc.days.length : 0,
  };
  // R3-C (AI_MODE=hybrid): new notes → the local AI translates/explains them in the background.
  // Never blocks or fails the pack; when Ollama is not ready the job says it was skipped.
  if (generateTopics) {
    const enhancement = await scheduleEnhancementAfterGeneration({ ownerId, subjectId: subject._id, jobId });
    if (enhancement.enhancement !== 'off') Object.assign(result, enhancement);
    if (enhancement.enhancement === 'skipped' && enhancement.enhancementNote) warnings.push(enhancement.enhancementNote);
  }
  const step = clipStep(warnings.length ? `Done, with notes: ${warnings.join(' ')}` : 'Done');
  await reporter.flush();
  await Job.updateOne({ _id: jobId }, { $set: { result, step, progress: 100 } });
  return { ...result, warnings };
}
