import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { ExamQuestion, Material, Question, Subject, Topic } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { logger } from '../utils/logger.js';
import { ENGINE_VERSION, MAX_MATERIAL_CHARS, outlineToModelAnswer } from './examQuestions/engine.js';
import { fullQuestionText, looksLikeQuestionList, parseExamQuestions } from './examQuestions/parse.js';
import { planList } from './examQuestions/relist.js';
import { runExamMatching, semanticReady } from './examQuestions/runner.js';
import { loadMaterialTexts } from './generation/pipeline.js';
import { gradeOpenAnswerFree } from './generation/grading.js';
import { feedbackLanguage } from './local/translateFixed.js';
import { wordCount } from './local/text.js';
import { createMaterialsFromUploads } from './material.service.js';
import { assertSubjectOwned } from './subject.service.js';
import { consumeQuota } from './usage.service.js';

export const MAX_EXAM_QUESTIONS_PER_SUBJECT = 500;
const MAX_PRACTICE_QUESTIONS = 600;
const EXAM_ROLE = 'exam_questions';

const notFound = () => ApiError.notFound('Exam question not found');
const nothingFound = () =>
  new ApiError(
    422,
    'No questions were found in this text. Put each question on its own line or number them (1., 2., …).',
    'NO_QUESTIONS_FOUND',
  );

// ---------------------------------------------------------------------------
// Matching (lazy: recomputed when the topics, materials or practice questions changed)
// ---------------------------------------------------------------------------

/**
 * Fingerprint of everything a match depends on. Generation replaces topics and questions (new ids,
 * new updatedAt), uploads/deletions change the material list, note editing changes updatedAt. The version of
 * the matching itself counts too, so better matching reaches the questions that are already stored.
 */
export const computeMatchKey = async (userId, subjectId) => {
  const scope = { owner: userId, subject: subjectId };
  const [materials, topics, questionCount, lastQuestion] = await Promise.all([
    Material.find({ ...scope, status: 'ready', role: mongoose.trusted({ $ne: EXAM_ROLE }) })
      .select({ _id: 1 })
      .sort({ _id: 1 })
      .lean(),
    Topic.find(scope).select({ _id: 1, updatedAt: 1 }).sort({ _id: 1 }).lean(),
    Question.countDocuments(scope),
    Question.findOne(scope).sort({ _id: -1 }).select({ _id: 1 }).lean(),
  ]);
  const raw = JSON.stringify([
    ENGINE_VERSION,
    semanticReady(),
    materials.map((m) => String(m._id)),
    topics.map((t) => `${t._id}:${t.updatedAt?.getTime?.() ?? ''}`),
    questionCount,
    lastQuestion ? String(lastQuestion._id) : '',
  ]);
  return crypto.createHash('sha1').update(raw).digest('hex');
};

const toObjectId = (id) => (mongoose.isValidObjectId(id) ? new mongoose.Types.ObjectId(String(id)) : null);

const inFlight = new Map();

/**
 * Recomputes the matches of the subject's stale exam questions (all of them with `force`).
 * Concurrent calls for one subject share the same run.
 */
export function refreshMatches(userId, subjectId, { force = false } = {}) {
  const key = `${userId}:${subjectId}`;
  const current = inFlight.get(key);
  if (current) {
    current.dirty = true;
    if (force) current.force = true;
    return current.promise;
  }
  const entry = { dirty: false, force };
  entry.promise = (async () => {
    let changed = 0;
    do {
      const runForce = entry.force;
      entry.dirty = false;
      entry.force = false;
      changed += await doRefresh(userId, subjectId, { force: runForce });
    } while (entry.dirty);
    return changed;
  })().finally(() => inFlight.delete(key));
  inFlight.set(key, entry);
  return entry.promise;
}

const doRefresh = async (userId, subjectId, { force }) => {
  const matchKey = await computeMatchKey(userId, subjectId);
  const filter = { owner: userId, subject: subjectId };
  if (!force) filter.matchKey = mongoose.trusted({ $ne: matchKey });
  const stale = await ExamQuestion.find(filter).select({ _id: 1, text: 1, parts: 1, group: 1 }).sort({ order: 1 }).lean();
  if (!stale.length) return 0;

  const [topics, { materials }, practiceQuestions] = await Promise.all([
    Topic.find({ owner: userId, subject: subjectId }).sort({ order: 1 }).lean(),
    loadMaterialTexts(subjectId, userId, MAX_MATERIAL_CHARS),
    Question.find({ owner: userId, subject: subjectId })
      .select({ _id: 1, prompt: 1, modelAnswer: 1 })
      .sort({ _id: 1 })
      .limit(MAX_PRACTICE_QUESTIONS)
      .lean(),
  ]);
  const results = await runExamMatching({ topics, materials, practiceQuestions, questions: stale });
  const now = new Date();
  await Promise.all(
    stale.map((q, i) => {
      const r = results[i];
      return ExamQuestion.updateOne(
        { _id: q._id, owner: userId },
        {
          $set: {
            matchedTopics: r.matchedTopics.map((m) => ({ topic: toObjectId(m.topic), title: m.title, score: m.score })).filter((m) => m.topic),
            matchStrength: r.matchStrength,
            outline: {
              keyTerms: r.outline.keyTerms,
              points: r.outline.points,
              sources: r.outline.sources.map((s) => ({ ...s, topic: s.topic ? toObjectId(s.topic) : null })),
            },
            relatedQuestions: r.relatedQuestions.map(toObjectId).filter(Boolean),
            matchKey,
            matchedAt: now,
          },
        },
      );
    }),
  );
  return stale.length;
};

/** Refreshes, but never fails the caller because of matching (questions are still listed). */
const refreshQuietly = async (userId, subjectId, options) => {
  try {
    await refreshMatches(userId, subjectId, options);
  } catch (err) {
    logger.warn('Exam-question matching failed', { subjectId: String(subjectId), error: err.message });
  }
};

// ---------------------------------------------------------------------------
// Listing
// ---------------------------------------------------------------------------

const listSources = (questions, materials) => {
  const byId = new Map(materials.map((m) => [String(m._id), m]));
  const groups = new Map();
  for (const q of questions) {
    const id = q.sourceMaterial ? String(q.sourceMaterial) : null;
    const key = id ?? 'pasted';
    if (!groups.has(key)) {
      const material = id ? byId.get(id) : null;
      groups.set(key, {
        material: id,
        name: material?.originalName ?? (q.sourceName || (id ? 'Deleted file' : 'Pasted questions')),
        materialExists: Boolean(material),
        count: 0,
      });
    }
    groups.get(key).count += 1;
  }
  return [...groups.values()];
};

export async function listExamQuestions(userId, subjectId) {
  await assertSubjectOwned(userId, subjectId);
  await refreshQuietly(userId, subjectId);
  const [examQuestions, materials] = await Promise.all([
    ExamQuestion.find({ owner: userId, subject: subjectId }).sort({ order: 1, _id: 1 }),
    Material.find({ owner: userId, subject: subjectId, role: EXAM_ROLE }).select({ _id: 1, originalName: 1 }).lean(),
  ]);
  return { examQuestions, sources: listSources(examQuestions, materials) };
}

export async function rematchExamQuestions(userId, subjectId) {
  await assertSubjectOwned(userId, subjectId);
  await refreshMatches(userId, subjectId, { force: true });
  return listExamQuestions(userId, subjectId);
}

// ---------------------------------------------------------------------------
// Creating
// ---------------------------------------------------------------------------

/**
 * Stores parsed questions after the subject's existing ones. When a list is read again, `previous` holds the
 * questions it had and `elsewhere` the subject's other questions: a question with the same text stays the same
 * record, with its answers, confidence and everything the student has recalled; only questions that are no longer
 * in the list are removed.
 */
const storeQuestions = async (userId, subjectId, parsed, { sourceMaterial = null, sourceName = '', previous = [], elsewhere = [] } = {}) => {
  const { items, gone, added } = planList(parsed, { previous, elsewhere });
  const existing = await ExamQuestion.countDocuments({ owner: userId, subject: subjectId });
  if (added > 0 && existing - gone.length + added > MAX_EXAM_QUESTIONS_PER_SUBJECT) {
    throw ApiError.conflict(
      `A subject can hold up to ${MAX_EXAM_QUESTIONS_PER_SUBJECT} exam questions. Remove some lists first.`,
      'EXAM_QUESTION_LIMIT',
    );
  }
  const last = await ExamQuestion.findOne({ owner: userId, subject: subjectId }).sort({ order: -1 }).select({ order: 1 }).lean();
  const start = previous.length ? Math.min(...previous.map((p) => p.order)) : last ? last.order + 1 : 0;
  if (gone.length) await ExamQuestion.deleteMany({ _id: mongoose.trusted({ $in: gone.map((p) => p._id) }), owner: userId });
  const shift = items.length - previous.length;
  if (previous.length && shift) {
    // Questions added after this list keep their place after it.
    await ExamQuestion.updateMany(
      { owner: userId, subject: subjectId, order: mongoose.trusted({ $gt: Math.max(...previous.map((p) => p.order)) }) },
      { $inc: { order: shift } },
    );
  }
  const docs = items.map(({ question: q, same }, i) => ({
    _id: same?._id ?? new mongoose.Types.ObjectId(),
    order: start + i,
    text: q.text,
    parts: q.parts,
    group: q.group,
    sourceMaterial,
    sourceName: String(sourceName || '').slice(0, 255),
  }));
  const fresh = docs.filter((_, i) => !items[i].same).map((d) => ({ ...d, owner: userId, subject: subjectId }));
  if (fresh.length) await ExamQuestion.insertMany(fresh);
  await Promise.all(
    docs.filter((_, i) => items[i].same).map(({ _id, ...changes }) => ExamQuestion.updateOne({ _id, owner: userId }, { $set: changes })),
  );
  return docs.map((d) => d._id);
};

const reload = (userId, ids) =>
  ExamQuestion.find({ owner: userId, _id: mongoose.trusted({ $in: ids }) }).sort({ order: 1, _id: 1 });

/** Parses pasted text without storing anything (preview in the UI). */
export function previewExamQuestions(text) {
  return parseExamQuestions(text).questions;
}

export async function addExamQuestionsFromText(userId, subjectId, text) {
  await assertSubjectOwned(userId, subjectId);
  const { questions } = parseExamQuestions(text);
  if (!questions.length) throw nothingFound();
  const ids = await storeQuestions(userId, subjectId, questions, { sourceName: 'Pasted questions' });
  await refreshQuietly(userId, subjectId);
  return reload(userId, ids);
}

/** Parses a material's text into its exam questions (replacing an earlier parse of the same material). */
const importFromMaterial = async (userId, material) => {
  const doc = await Material.findOne({ _id: material._id, owner: userId }).select('+text').lean();
  const { questions } = parseExamQuestions(doc?.text ?? '');
  if (!questions.length) return { ids: [], found: 0 };
  // The same list uploaded once more is a new file with the old questions.
  const all = await ExamQuestion.find({ owner: userId, subject: material.subject })
    .select({ _id: 1, order: 1, text: 1, parts: 1, sourceMaterial: 1 })
    .lean();
  const ofThisList = (q) => String(q.sourceMaterial ?? '') === String(material._id);
  const ids = await storeQuestions(userId, material.subject, questions, {
    sourceMaterial: material._id,
    sourceName: material.originalName,
    previous: all.filter(ofThisList),
    elsewhere: all.filter((q) => !ofThisList(q)),
  });
  return { ids, found: questions.length };
};

const areRealQuestions = async (userId, materialId, questions) => {
  const doc = await Material.findOne({ _id: materialId, owner: userId }).select('+text').lean();
  return looksLikeQuestionList(doc?.text ?? '') || Boolean(await ExamQuestion.exists({ ...questions, userAnswer: mongoose.trusted({ $nin: ['', null] }) }));
};

/** A scanned file that was given as the lecturer's list, now that it has a text: see importExamQuestionFiles. */
export async function sortListFile(userId, file) {
  if (looksLikeQuestionList(file.text)) await setMaterialRole(userId, file._id, EXAM_ROLE);
  else await Material.updateOne({ _id: file._id, owner: userId }, { $set: { role: 'material' } });
}

/**
 * Uploads files with the lecturer's questions: each is stored as a material with role 'exam_questions' (so it never becomes a topic)
 * and parsed into questions. A lecture that was put here by mistake (looksLikeQuestionList) is stored as study material, so that
 * nobody has to look for a menu to get notes from it.
 */
export async function importExamQuestionFiles(userId, subjectId, files) {
  const materials = await createMaterialsFromUploads(userId, subjectId, files, { role: EXAM_ROLE });
  const allIds = [];
  const results = [];
  for (const material of materials) {
    if (material.status !== 'ready' || material.role !== EXAM_ROLE) {
      results.push({ material, found: 0 });
      continue;
    }
    const { ids, found } = await importFromMaterial(userId, material);
    allIds.push(...ids);
    results.push({ material, found });
  }
  if (allIds.length) await refreshQuietly(userId, subjectId);
  return { materials, results, examQuestions: allIds.length ? await reload(userId, allIds) : [] };
}

/**
 * Marks a material as an exam-question list (parses it) or back as normal study material. `keepQuestions`: notes are made
 * from the file, and the questions that were taken out of it stay, unless it was a lecture and nobody answered them.
 */
export async function setMaterialRole(userId, materialId, role, { keepQuestions = false } = {}) {
  const material = await Material.findOne({ _id: materialId, owner: userId });
  if (!material) throw ApiError.notFound('Material not found');
  if (role === EXAM_ROLE && material.status !== 'ready') {
    throw new ApiError(422, 'This file could not be read, so no questions can be taken from it.', 'MATERIAL_NOT_READY');
  }
  let found = 0;
  if (role === EXAM_ROLE) {
    // Parse first: a file without questions is not switched.
    const doc = await Material.findOne({ _id: material._id, owner: userId }).select('+text').lean();
    if (!parseExamQuestions(doc?.text ?? '').questions.length) throw nothingFound();
    material.role = role;
    await material.save();
    ({ found } = await importFromMaterial(userId, material));
    await refreshQuietly(userId, material.subject);
  } else {
    material.role = 'material';
    await material.save();
    const questions = { owner: userId, subject: material.subject, sourceMaterial: material._id };
    if (!(keepQuestions && (await areRealQuestions(userId, material._id, questions)))) await ExamQuestion.deleteMany(questions);
  }
  return { material, examQuestionCount: found };
}

// ---------------------------------------------------------------------------
// One question
// ---------------------------------------------------------------------------

export async function getExamQuestion(userId, examQuestionId) {
  const question = await ExamQuestion.findOne({ _id: examQuestionId, owner: userId });
  if (!question) throw notFound();
  return question;
}

export async function updateExamQuestion(userId, examQuestionId, changes) {
  const question = await getExamQuestion(userId, examQuestionId);
  const textChanged =
    (changes.text !== undefined && changes.text !== question.text) ||
    (changes.parts !== undefined && JSON.stringify(changes.parts) !== JSON.stringify(question.parts));
  for (const field of ['userAnswer', 'confidence', 'text', 'parts', 'group']) {
    if (changes[field] !== undefined) question[field] = changes[field];
  }
  if (textChanged) {
    question.matchKey = '';
    question.matchStrength = 'pending';
  }
  await question.save();
  if (textChanged) {
    await refreshQuietly(userId, question.subject);
    return getExamQuestion(userId, examQuestionId);
  }
  return question;
}

export async function deleteExamQuestion(userId, examQuestionId) {
  const { deletedCount } = await ExamQuestion.deleteOne({ _id: examQuestionId, owner: userId });
  if (!deletedCount) throw notFound();
}

/** Deletes all of a subject's exam questions, or those of one list (`source`: material id or 'pasted'). */
export async function deleteExamQuestions(userId, subjectId, { source } = {}) {
  await assertSubjectOwned(userId, subjectId);
  const filter = { owner: userId, subject: subjectId };
  if (source === 'pasted') filter.sourceMaterial = null;
  else if (source) filter.sourceMaterial = source;
  const { deletedCount } = await ExamQuestion.deleteMany(filter);
  return deletedCount;
}

/**
 * Self-test: grades the student's answer against the answer outline for free: by the local AI when it runs, else by words.
 * @returns {{ result: { score, feedback, modelAnswer }, examQuestion }}
 */
export async function gradeExamAnswer(userId, examQuestionId, { answer, saveAnswer = false, language }) {
  let question = await getExamQuestion(userId, examQuestionId);
  await refreshQuietly(userId, question.subject);
  question = await getExamQuestion(userId, examQuestionId);
  const modelAnswer = outlineToModelAnswer(question.outline);
  if (question.matchStrength === 'none' || wordCount(modelAnswer) < 8) {
    throw new ApiError(
      422,
      'Your materials do not cover this question well enough to check an answer automatically. Compare it with your notes yourself.',
      'NO_OUTLINE',
    );
  }
  await consumeQuota(userId, 'gradings');
  const subject = await Subject.findOne({ _id: question.subject, owner: userId }).select({ language: 1 }).lean();
  const graded = await gradeOpenAnswerFree({
    question: { prompt: fullQuestionText(question), modelAnswer },
    answer,
    language: feedbackLanguage(language, subject?.language),
  });
  // Grading can take some seconds: go on with the question as it is now.
  question = await getExamQuestion(userId, examQuestionId);
  const practice = question.practice ?? {};
  question.practice = {
    attempts: (practice.attempts ?? 0) + 1,
    lastScore: graded.score,
    bestScore: Math.max(graded.score, practice.bestScore ?? 0),
    lastPracticedAt: new Date(),
  };
  if (saveAnswer) question.userAnswer = answer;
  await question.save();
  return { result: { score: graded.score, feedback: graded.feedback, modelAnswer }, examQuestion: question };
}
