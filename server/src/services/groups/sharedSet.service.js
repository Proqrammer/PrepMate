/**
 * Shared question sets (W3 #13): snapshot copies of selected practice questions and exam-question
 * outlines published by a member into a group, and members' practice runs of them.
 *
 * Privacy/copyright: only the selected questions' prompt, options, model answer, explanation and topic
 * title (and for exam questions: text, sub-questions, key terms and outline points WITHOUT file/slide
 * sources) are copied. Materials, extracted text, personal notes, highlights, the sharer's own answers,
 * confidence and practice statistics are never read into a set.
 */
import mongoose from 'mongoose';
import {
  ExamQuestion,
  Material,
  QuizRoom,
  Question,
  SetAttempt,
  SharedSet,
  SHARED_SET_MAX_ITEMS,
  Subject,
  Topic,
} from '../../models/index.js';
import { ApiError } from '../../utils/ApiError.js';
import { gradeOpenAnswer } from '../generation/grading.js';
import { feedbackLanguage } from '../local/translateFixed.js';
import { mcqFeedback } from '../mockExam.service.js';
import { consumeQuota, releaseQuota } from '../usage.service.js';
import { assertMember, loadGroupForMember, nameOf, namesOf, sameId } from './access.js';

export const MAX_SETS_PER_GROUP = 200;
const SELF_SCORES = { knew: 10, partly: 5, missed: 0 };

const setNotFound = () => ApiError.notFound('Question set not found');
const roundOne = (value) => Math.round(value * 10) / 10;

/** Loads a set of a group the user is a member of (404 otherwise). */
export async function loadSetForMember(userId, setId) {
  const set = await SharedSet.findById(setId).lean();
  if (!set) throw setNotFound();
  try {
    await assertMember(userId, set.group);
  } catch {
    throw setNotFound();
  }
  return set;
}

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Explanations of generated questions cite their source ("… in your materials (Week 3.pdf, slide 4) …").
 * File names stay private like outline sources: a parenthesis naming one of the subject's files is
 * dropped, and any other mention of a file name is removed.
 */
export function sourceStripper(fileNames) {
  const names = [...new Set(fileNames.map((n) => (typeof n === 'string' ? n.trim() : '')).filter((n) => n.length >= 3))].sort(
    (a, b) => b.length - a.length,
  );
  if (!names.length) return (text) => text ?? '';
  const any = names.map(escapeRegex).join('|');
  const inParens = new RegExp(`\\s*\\((?:[^()]*?)(?:${any})(?:[^()]*?)\\)`, 'gi');
  const bare = new RegExp(`(?:${any})`, 'gi');
  return (text) =>
    String(text ?? '')
      .replace(inParens, '')
      .replace(bare, '')
      .replace(/[ \t]{2,}/g, ' ');
}

const DELETED_SOURCE_PARENS =
  /\s*\([^()]*?(?:\.(?:pdf|docx?|pptx?|txt|md|csv|rtf|odt|odp|mp3|wav|m4a|aac|ogg|flac|opus)\b|,\s*(?:slides?|pages?|pp?\.)\s*\d+(?:\s*[-–]\s*\d+)?(?:\s*,[^()]*)?)[^()]*\)/gi;

const orderBy = (docs, ids) => {
  const byId = new Map(docs.map((d) => [String(d._id), d]));
  return ids.map((id) => byId.get(String(id))).filter(Boolean);
};

export async function shareSet(userId, groupId, { subjectId, title, description, questionIds, examQuestionIds }) {
  await loadGroupForMember(userId, groupId, { lean: true });
  const subject = await Subject.findOne({ _id: subjectId, owner: userId }, { name: 1, language: 1 }).lean();
  if (!subject) throw ApiError.notFound('Subject not found');
  const total = questionIds.length + examQuestionIds.length;
  if (!total) throw ApiError.badRequest('Select at least one question to share');
  if (total > SHARED_SET_MAX_ITEMS) throw ApiError.badRequest(`A shared set can hold at most ${SHARED_SET_MAX_ITEMS} questions`);
  if ((await SharedSet.countDocuments({ group: groupId })) >= MAX_SETS_PER_GROUP) {
    throw ApiError.conflict(`A group can hold at most ${MAX_SETS_PER_GROUP} shared sets`, 'SET_LIMIT_REACHED');
  }

  const scope = { owner: userId, subject: subject._id };
  const [questions, examQuestions] = await Promise.all([
    questionIds.length
      ? Question.find(
          { ...scope, _id: mongoose.trusted({ $in: questionIds }) },
          { type: 1, prompt: 1, options: 1, correctOptionIndex: 1, modelAnswer: 1, explanation: 1, topic: 1, origin: 1 },
        ).lean()
      : [],
    examQuestionIds.length
      ? ExamQuestion.find({ ...scope, _id: mongoose.trusted({ $in: examQuestionIds }) }, { text: 1, parts: 1, outline: 1, matchedTopics: 1 }).lean()
      : [],
  ]);
  if (questions.length !== new Set(questionIds).size || examQuestions.length !== new Set(examQuestionIds).size) {
    throw ApiError.badRequest('Some of the selected questions were not found in this subject');
  }
  const [topics, materials] = await Promise.all([
    Topic.find(scope, { title: 1, 'sources.files.name': 1 }).lean(),
    Material.find(scope, { originalName: 1 }).lean(),
  ]);
  const topicTitle = new Map(topics.map((t) => [String(t._id), t.title]));
  const knownFiles = [
    ...materials.map((m) => m.originalName),
    ...topics.flatMap((t) => (t.sources?.files ?? []).map((f) => f.name)),
    ...examQuestions.flatMap((eq) => (eq.outline?.points ?? []).map((p) => (typeof p.source === 'string' ? p.source : null))),
  ];
  const stripKnown = sourceStripper(knownFiles);
  const strip = (text) =>
    stripKnown(text)
      .replace(DELETED_SOURCE_PARENS, '')
      .replace(/[ \t]{2,}/g, ' ');

  const items = [
    ...orderBy(questions, [...new Set(questionIds)]).map((q) => ({
      kind: q.type,
      topicTitle: topicTitle.get(String(q.topic)) ?? q.origin?.topicTitle ?? '',
      prompt: q.prompt,
      options: q.type === 'mcq' ? q.options : [],
      correctOptionIndex: q.type === 'mcq' ? q.correctOptionIndex : null,
      modelAnswer: strip(q.modelAnswer),
      explanation: strip(q.explanation),
    })),
    ...orderBy(examQuestions, [...new Set(examQuestionIds)]).map((eq) => ({
      kind: 'outline',
      topicTitle: eq.matchedTopics?.[0]?.title ?? '',
      prompt: eq.text,
      parts: eq.parts ?? [],
      keyTerms: (eq.outline?.keyTerms ?? []).map(({ term, definition }) => ({ term, definition })),
      // Outline points only: their `source` (file name / slides) stays private.
      points: (eq.outline?.points ?? []).map(({ text, kind }) => ({ text, kind })),
    })),
  ];
  const counts = { mcq: 0, open: 0, outline: 0 };
  for (const item of items) counts[item.kind] += 1;

  const set = await SharedSet.create({
    group: groupId,
    sharedBy: userId,
    sharedByName: await nameOf(userId),
    title,
    description: description ?? '',
    sourceSubject: subject._id,
    sourceSubjectName: subject.name,
    language: subject.language || 'en',
    items,
    counts,
  });
  return serializeSet(set.toObject(), userId, { canDelete: true });
}

const summarize = (set, userId, { canDelete, sharerName, mine }) => ({
  id: String(set._id),
  groupId: String(set.group),
  title: set.title,
  description: set.description ?? '',
  sharedBy: { id: String(set.sharedBy), name: sharerName ?? set.sharedByName },
  sharedByYou: sameId(set.sharedBy, userId),
  // Only the subject's name is shown; the reference itself is never exposed.
  sourceSubjectName: set.sourceSubjectName ?? '',
  counts: set.counts,
  itemCount: set.items?.length ?? set.itemCount ?? 0,
  createdAt: set.createdAt,
  canDelete,
  myAttempts: mine ?? { count: 0, best: null, last: null },
});

function serializeSet(set, userId, { canDelete, sharerName, mine } = {}) {
  return {
    ...summarize(set, userId, { canDelete, sharerName, mine }),
    language: set.language,
    items: set.items.map((item, index) => ({
      index,
      kind: item.kind,
      topicTitle: item.topicTitle,
      prompt: item.prompt,
      options: item.options ?? [],
      correctOptionIndex: item.correctOptionIndex ?? null,
      modelAnswer: item.modelAnswer ?? '',
      explanation: item.explanation ?? '',
      parts: item.parts ?? [],
      keyTerms: item.keyTerms ?? [],
      points: item.points ?? [],
    })),
  };
}

async function myAttemptStats(userId, setIds) {
  if (!setIds.length) return new Map();
  const attempts = await SetAttempt.find(
    { owner: userId, set: mongoose.trusted({ $in: setIds }) },
    { set: 1, status: 1, totalScore: 1, completedAt: 1 },
  ).lean();
  const stats = new Map();
  for (const a of attempts) {
    const key = String(a.set);
    const entry = stats.get(key) ?? { count: 0, best: null, last: null };
    entry.count += 1;
    if (a.status === 'completed') {
      entry.best = entry.best === null ? a.totalScore : Math.max(entry.best, a.totalScore);
      if (!entry.last || new Date(a.completedAt) > new Date(entry.last.completedAt)) entry.last = { score: a.totalScore, completedAt: a.completedAt };
    }
    stats.set(key, entry);
  }
  return stats;
}

export async function listSets(userId, groupId) {
  const group = await loadGroupForMember(userId, groupId, { lean: true });
  const sets = await SharedSet.find({ group: group._id }, { items: 0 }).sort({ createdAt: -1 }).lean();
  const itemCounts = new Map(sets.map((s) => [String(s._id), (s.counts?.mcq ?? 0) + (s.counts?.open ?? 0) + (s.counts?.outline ?? 0)]));
  const [names, mine] = await Promise.all([namesOf(sets.map((s) => s.sharedBy)), myAttemptStats(userId, sets.map((s) => s._id))]);
  const isOwner = sameId(group.owner, userId);
  return sets.map((s) =>
    summarize({ ...s, itemCount: itemCounts.get(String(s._id)) }, userId, {
      canDelete: isOwner || sameId(s.sharedBy, userId),
      sharerName: names.get(String(s.sharedBy)),
      mine: mine.get(String(s._id)),
    }),
  );
}

export async function getSet(userId, setId) {
  const set = await loadSetForMember(userId, setId);
  const group = await loadGroupForMember(userId, set.group, { lean: true });
  const [names, mine] = await Promise.all([namesOf([set.sharedBy]), myAttemptStats(userId, [set._id])]);
  return serializeSet(set, userId, {
    canDelete: sameId(group.owner, userId) || sameId(set.sharedBy, userId),
    sharerName: names.get(String(set.sharedBy)),
    mine: mine.get(String(set._id)),
  });
}

export async function deleteSet(userId, setId) {
  const set = await loadSetForMember(userId, setId);
  const group = await loadGroupForMember(userId, set.group, { lean: true });
  if (!sameId(set.sharedBy, userId) && !sameId(group.owner, userId)) {
    throw new ApiError(403, 'Only the member who shared this set or the group owner can delete it', 'FORBIDDEN');
  }
  await Promise.all([SetAttempt.deleteMany({ set: set._id }), QuizRoom.updateMany({ set: set._id }, { $set: { set: null } })]);
  await SharedSet.deleteOne({ _id: set._id });
}

export { detachSubjectFromSets } from './cascade.js';

// ---- Practice runs ---------------------------------------------------------------------------

const isAnswered = (item) => Boolean(item.answeredAt);

export function serializeAttempt(attempt) {
  const plain = typeof attempt.toObject === 'function' ? attempt.toObject() : attempt;
  return {
    id: String(plain._id),
    groupId: String(plain.group),
    setId: String(plain.set),
    setTitle: plain.setTitle,
    status: plain.status,
    totalScore: plain.totalScore,
    startedAt: plain.startedAt,
    completedAt: plain.completedAt,
    itemCount: plain.items.length,
    answeredCount: plain.items.filter(isAnswered).length,
    items: plain.items.map((item, index) => {
      const answered = isAnswered(item);
      const reveal = answered || plain.status === 'completed';
      return {
        index,
        kind: item.kind,
        topicTitle: item.topicTitle,
        prompt: item.prompt,
        options: item.options,
        parts: item.parts,
        answer: item.answer,
        selectedOptionIndex: item.selectedOptionIndex,
        selfAssessment: item.selfAssessment,
        score: item.score,
        feedback: item.feedback,
        answeredAt: item.answeredAt,
        // Answers are hidden until the item is answered (or the run is finished).
        correctOptionIndex: reveal ? item.correctOptionIndex : null,
        modelAnswer: reveal ? item.modelAnswer : '',
        explanation: reveal ? item.explanation : '',
        points: reveal ? item.points : [],
      };
    }),
  };
}

const shuffle = (list) => {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
};

export async function startAttempt(userId, setId, { kinds, questionCount, shuffle: shuffled }) {
  const set = await loadSetForMember(userId, setId);
  let indexes = set.items.map((item, index) => ({ item, index })).filter(({ item }) => !kinds?.length || kinds.includes(item.kind));
  if (!indexes.length) throw ApiError.conflict('This set has no questions of the chosen kind', 'NO_QUESTIONS');
  if (shuffled) indexes = shuffle(indexes);
  if (questionCount) indexes = indexes.slice(0, questionCount);
  const attempt = await SetAttempt.create({
    owner: userId,
    group: set.group,
    set: set._id,
    setTitle: set.title,
    language: set.language,
    items: indexes.map(({ item, index }) => ({
      setIndex: index,
      kind: item.kind,
      topicTitle: item.topicTitle,
      prompt: item.prompt,
      options: item.options,
      correctOptionIndex: item.correctOptionIndex,
      modelAnswer: item.modelAnswer,
      explanation: item.explanation,
      parts: item.parts,
      points: item.points,
    })),
  });
  return serializeAttempt(attempt);
}

const attemptNotFound = () => ApiError.notFound('Practice run not found');

export async function getAttempt(userId, attemptId) {
  const attempt = await SetAttempt.findOne({ _id: attemptId, owner: userId }).lean();
  if (!attempt) throw attemptNotFound();
  return attempt;
}

export async function listMyAttempts(userId, setId) {
  const set = await loadSetForMember(userId, setId);
  const attempts = await SetAttempt.find({ owner: userId, set: set._id }, { items: 0 }).sort({ createdAt: -1 }).limit(20).lean();
  return attempts.map((a) => ({
    id: String(a._id),
    status: a.status,
    totalScore: a.totalScore,
    startedAt: a.startedAt,
    completedAt: a.completedAt,
  }));
}

const alreadyAnswered = () => ApiError.conflict('This question has already been answered', 'ALREADY_ANSWERED');

export async function answerAttemptItem(userId, attemptId, { index, selectedOptionIndex, answer, selfAssessment, language }) {
  const attempt = await getAttempt(userId, attemptId);
  if (attempt.status !== 'in_progress') throw ApiError.conflict('This practice run is already finished', 'ATTEMPT_COMPLETED');
  if (index >= attempt.items.length) throw ApiError.badRequest(`index must be between 0 and ${attempt.items.length - 1}`);
  const item = attempt.items[index];
  if (isAnswered(item)) throw alreadyAnswered();

  let graded;
  let quotaUsed = false;
  if (item.kind === 'mcq') {
    if (selectedOptionIndex === undefined) throw ApiError.badRequest('selectedOptionIndex is required for a multiple-choice question');
    if (selectedOptionIndex >= item.options.length) {
      throw ApiError.badRequest(`selectedOptionIndex must be between 0 and ${item.options.length - 1}`);
    }
    graded = {
      selectedOptionIndex,
      score: selectedOptionIndex === item.correctOptionIndex ? 10 : 0,
      feedback: mcqFeedback(item, selectedOptionIndex, feedbackLanguage(language, attempt.language)),
    };
  } else if (selfAssessment) {
    // Exam-question outlines (and open questions, if the student prefers) are self-checked.
    graded = { selfAssessment, score: SELF_SCORES[selfAssessment], feedback: '' };
  } else if (item.kind === 'open') {
    const text = (answer ?? '').trim();
    if (!text) throw ApiError.badRequest('answer is required for an open question');
    await consumeQuota(userId, 'gradings');
    quotaUsed = true;
    try {
      const result = await gradeOpenAnswer({
        question: { prompt: item.prompt, modelAnswer: item.modelAnswer, explanation: item.explanation },
        answer: text,
        language: feedbackLanguage(language, attempt.language),
      });
      graded = { answer: text, score: Math.min(10, Math.max(0, Math.round(Number(result?.score) || 0))), feedback: String(result?.feedback ?? '') };
    } catch (err) {
      await releaseQuota(userId, 'gradings');
      throw err;
    }
  } else {
    throw ApiError.badRequest('selfAssessment is required for an exam-question outline');
  }

  const prefix = `items.${index}`;
  const set = { [`${prefix}.answeredAt`]: new Date(), [`${prefix}.score`]: graded.score, [`${prefix}.feedback`]: graded.feedback };
  if (graded.selectedOptionIndex !== undefined) set[`${prefix}.selectedOptionIndex`] = graded.selectedOptionIndex;
  if (graded.answer !== undefined) set[`${prefix}.answer`] = graded.answer;
  if (graded.selfAssessment !== undefined) set[`${prefix}.selfAssessment`] = graded.selfAssessment;
  const updated = await SetAttempt.findOneAndUpdate(
    { _id: attempt._id, owner: userId, status: 'in_progress', [`${prefix}.answeredAt`]: null },
    { $set: set },
    { returnDocument: 'after' },
  ).lean();
  if (!updated) {
    if (quotaUsed) await releaseQuota(userId, 'gradings');
    throw alreadyAnswered();
  }
  return serializeAttempt(updated);
}

export async function finishAttempt(userId, attemptId) {
  for (let i = 0; i < 5; i += 1) {
    const attempt = await getAttempt(userId, attemptId);
    if (attempt.status === 'completed') return serializeAttempt(attempt);
    const sum = attempt.items.reduce((acc, item) => acc + (isAnswered(item) ? item.score ?? 0 : 0), 0);
    const totalScore = attempt.items.length ? roundOne(sum / attempt.items.length) : 0;
    const stillUnanswered = {};
    attempt.items.forEach((item, idx) => {
      if (!isAnswered(item)) stillUnanswered[`items.${idx}.answeredAt`] = null;
    });
    const updated = await SetAttempt.findOneAndUpdate(
      { _id: attempt._id, owner: userId, status: 'in_progress', ...stillUnanswered },
      { $set: { status: 'completed', totalScore, completedAt: new Date() } },
      { returnDocument: 'after' },
    ).lean();
    if (updated) return serializeAttempt(updated);
  }
  throw new ApiError(503, 'Could not finish the practice run, please try again', 'SERVICE_UNAVAILABLE');
}
