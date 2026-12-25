/**
 * Answering exam questions from memory: today's questions, the list of a course, attempts, suggested
 * questions. The questions and their outlines come from examQuestion.service.js; the progress is stored
 * on the question (`recall`), the written answers in RecallAttempt.
 */
import mongoose from 'mongoose';
import { ExamQuestion, Material, Question, RecallAttempt, Subject, Topic, User } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { logger } from '../utils/logger.js';
import { listExamQuestions, MAX_EXAM_QUESTIONS_PER_SUBJECT, refreshMatches } from './examQuestion.service.js';
import { dedupeKey } from './local/text.js';
import { getSubjectMastery } from './mastery.service.js';
import { sortWeakestFirst } from './progress/mastery.js';
import { daysUntil, localDayKey, resolveTimeZone, utcDayKey } from './progress/time.js';
import { coverage, ideasOf } from './recall/ideas.js';
import { addDays, applyResult, DAILY_TARGET, pickToday, progressOn, resultOf } from './recall/schedule.js';
import { buildSuggestions } from './recall/suggest.js';
import { getOwnedSubject } from './subject.service.js';
import { recordAnswer } from './usageEvents.service.js';

/** A list of exam questions is not a slide file. Old materials have no `role`. */
const slidesOnly = () => ({ role: mongoose.trusted({ $ne: 'exam_questions' }) });
const plain = (doc) => (typeof doc?.toObject === 'function' ? doc.toObject() : doc);
const plainRecall = (question) => plain(question.recall);

/** The student's calendar for one request. */
const clock = (tz) => {
  const zone = resolveTimeZone(tz);
  const now = new Date();
  return { today: localDayKey(now, zone), daysLeft: (examDate) => daysUntil(examDate, now, zone) };
};
const examDayOf = (subject) => (subject.examDate ? utcDayKey(subject.examDate) : null);

// ---------------------------------------------------------------------------
// What the client gets
// ---------------------------------------------------------------------------

const presentQuestion = (question, { today, examDay, materials }) => {
  const progress = progressOn(plainRecall(question), today, examDay);
  const gap = coverage(question) === 'gap';
  return {
    id: String(question._id),
    subjectId: String(question.subject),
    order: question.order,
    text: question.text,
    parts: [...(question.parts ?? [])],
    group: question.group ?? null,
    origin: question.origin ?? 'lecturer',
    state: progress.state,
    uncovered: gap, // no slide found: the student marks the own answer
    unsure: !gap && question.matchStrength === 'weak',
    dueOn: progress.dueOn,
    returnsIn: progress.returnsIn,
    lastAnsweredOn: progress.lastDay,
    ...(materials ? { ideas: ideasOf(plain(question), materials) } : {}),
  };
};

/** New questions: those the slides answer first, and among them the lecturer's own before the suggested ones. */
const rankOf = (question) => (coverage(question) === 'gap' ? 2 : 0) + ((question.origin ?? 'lecturer') === 'lecturer' ? 0 : 1);

/** Today's part of a course: { done, next } (question documents). */
const todayOf = (questions, { today, examDay }) => {
  const rows = questions.map((doc) => ({ doc, order: doc.order, rank: rankOf(doc), recall: plainRecall(doc), askable: coverage(doc) !== 'pending' }));
  const { done, next } = pickToday(rows, { today, examDay });
  const answeredAt = (row) => row.recall?.answeredAt?.getTime?.() ?? 0;
  return { done: done.sort((a, b) => answeredAt(a) - answeredAt(b)).map((row) => row.doc), next: next.map((row) => row.doc) };
};

const summarize = (subject, questions, { today, daysLeft }, hasMaterials) => {
  const examDay = examDayOf(subject);
  let known = 0;
  let gaps = 0;
  for (const question of questions) {
    if (coverage(question) === 'gap') gaps += 1;
    if (progressOn(plainRecall(question), today, examDay).state === 'known') known += 1;
  }
  return {
    id: String(subject._id),
    name: subject.name,
    examDate: subject.examDate ?? null,
    daysLeft: daysLeft(subject.examDate),
    known,
    total: questions.length,
    gaps,
    answeredToday: todayOf(questions, { today, examDay }).done.length,
    hasMaterials,
  };
};

const hasMaterials = async (userId, subjectId) => Boolean(await Material.exists({ owner: userId, subject: subjectId, ...slidesOnly() }));
const loadSources = (userId, subjectId) =>
  Material.find({ owner: userId, subject: subjectId, ...slidesOnly() }).select({ originalName: 1, 'pages.images': 1 }).sort({ _id: 1 }).lean();

// ---------------------------------------------------------------------------
// Matches with the slides (computed by examQuestion.service.js when topics or files changed)
// ---------------------------------------------------------------------------

/** Without a computed match there is nothing to compare with; a failing one must not hide the question. */
const refreshQuietly = async (userId, subjectId) => {
  try {
    await refreshMatches(userId, subjectId);
  } catch (err) {
    logger.warn('Exam-question matching failed', { subjectId: String(subjectId), error: err.message });
  }
};

const MAX_WAIT_MS = 5000;

/** New files can turn gaps into covered questions. A slow computation goes on, but the page does not wait for it. */
const refreshAll = async (userId, subjectIds) => {
  let timer;
  const enough = new Promise((resolve) => {
    timer = setTimeout(resolve, MAX_WAIT_MS);
  });
  await Promise.race([Promise.all(subjectIds.map((id) => refreshQuietly(userId, id))), enough]);
  clearTimeout(timer);
};

// ---------------------------------------------------------------------------
// Courses
// ---------------------------------------------------------------------------

/** Coming exams first (nearest first), then courses without a date, then past exams; newest first. */
const byExam = (a, b) => {
  const group = ({ summary: { daysLeft } }) => (daysLeft === null ? 1 : daysLeft < 0 ? 2 : 0);
  return group(a) - group(b) || (group(a) === 0 ? a.summary.daysLeft - b.summary.daysLeft : 0) || b.subject.createdAt - a.subject.createdAt;
};

/** All courses with their summary and questions. */
const loadCourses = async (userId, time) => {
  await refreshAll(userId, await ExamQuestion.distinct('subject', { owner: userId }));
  const [subjects, questions, withMaterials] = await Promise.all([
    Subject.find({ owner: userId, archived: mongoose.trusted({ $ne: true }) }).select({ name: 1, examDate: 1, createdAt: 1 }).lean(),
    ExamQuestion.find({ owner: userId }).select({ subject: 1, order: 1, origin: 1, matchStrength: 1, recall: 1, 'outline.points.kind': 1 }).lean(),
    Material.distinct('subject', { owner: userId, ...slidesOnly() }),
  ]);
  const bySubject = Map.groupBy(questions, (question) => String(question.subject));
  const slides = new Set(withMaterials.map(String));
  return subjects
    .map((subject) => {
      const id = String(subject._id);
      const own = bySubject.get(id) ?? [];
      return { subject, questions: own, summary: summarize(subject, own, time, slides.has(id)) };
    })
    .sort(byExam);
};

export async function listCourses(userId, { tz } = {}) {
  return (await loadCourses(userId, clock(tz))).map((course) => course.summary);
}

/** The course with something to do whose exam is next; when all is done, the first one with questions. */
const chooseCourse = (courses, { today }) => {
  const withQuestions = courses.filter((course) => course.questions.length);
  const open = withQuestions.find(
    ({ subject, questions, summary }) => (summary.daysLeft ?? 0) >= 0 && todayOf(questions, { today, examDay: examDayOf(subject) }).next.length,
  );
  return open ?? withQuestions[0] ?? null;
};

/** The questions of a course after their matches were refreshed (see listExamQuestions). */
const loadCourse = async (userId, subjectId, time) => {
  const subject = await getOwnedSubject(userId, subjectId);
  const { examQuestions } = await listExamQuestions(userId, subjectId);
  const summary = summarize(subject, examQuestions, time, await hasMaterials(userId, subjectId));
  return { subject, questions: examQuestions, summary, examDay: examDayOf(subject) };
};

export async function getCourse(userId, subjectId, { tz } = {}) {
  const time = clock(tz);
  const { questions, summary, examDay } = await loadCourse(userId, subjectId, time);
  return { course: summary, questions: questions.map((question) => presentQuestion(question, { today: time.today, examDay })) };
}

// ---------------------------------------------------------------------------
// Today
// ---------------------------------------------------------------------------

const readPlan = (plan, today) => (plan?.when && plan.forDate >= today ? { when: plan.when, forDate: plan.forDate } : null);

export async function getToday(userId, { subjectId, tz } = {}) {
  const time = clock(tz);
  const [courses, user] = await Promise.all([loadCourses(userId, time), User.findById(userId, { 'preferences.recallPlan': 1 }).lean()]);
  const chosen = subjectId ? { subject: { _id: subjectId } } : chooseCourse(courses, time);
  const answer = {
    course: null,
    courses: courses.map((course) => course.summary),
    target: DAILY_TARGET,
    doneToday: [],
    next: null,
    remaining: 0,
    plan: readPlan(user?.preferences?.recallPlan, time.today),
  };
  if (!chosen) return answer;

  const { subject, questions, summary, examDay } = await loadCourse(userId, chosen.subject._id, time);
  const materials = await loadSources(userId, subject._id);
  const { done, next } = todayOf(questions, { today: time.today, examDay });
  const present = (question) => presentQuestion(question, { today: time.today, examDay, materials });
  return {
    ...answer,
    course: summary,
    // The matches of this course may have just been computed: its row in the list has to agree.
    courses: answer.courses.map((course) => (course.id === summary.id ? summary : course)),
    doneToday: done.map(present),
    next: next.length ? present(next[0]) : null,
    remaining: next.length,
  };
}

/** Stores when tomorrow's questions will be answered; `null` removes the plan. */
export async function savePlan(userId, { when, tz }) {
  const plan = when ? { when, forDate: addDays(clock(tz).today, 1) } : null;
  const { matchedCount } = await User.updateOne(
    { _id: userId },
    plan ? { $set: { 'preferences.recallPlan': plan } } : { $unset: { 'preferences.recallPlan': 1 } },
    { runValidators: true },
  );
  if (!matchedCount) throw ApiError.unauthorized();
  return plan;
}

// ---------------------------------------------------------------------------
// One question
// ---------------------------------------------------------------------------

const findQuestion = async (userId, questionId) => {
  const question = await ExamQuestion.findOne({ _id: questionId, owner: userId });
  if (!question) throw ApiError.notFound('Exam question not found');
  return question;
};

/** Summary of a course from its stored questions. */
const loadSummary = async (userId, subject, time) => {
  const questions = await ExamQuestion.find({ owner: userId, subject: subject._id })
    .select({ subject: 1, order: 1, origin: 1, matchStrength: 1, recall: 1, 'outline.points.kind': 1 })
    .lean();
  return { questions, summary: summarize(subject, questions, time, await hasMaterials(userId, subject._id)) };
};

export async function getQuestion(userId, questionId, { tz } = {}) {
  const time = clock(tz);
  const { subject: subjectId } = await findQuestion(userId, questionId);
  await refreshQuietly(userId, subjectId);
  const [question, subject, materials] = await Promise.all([
    findQuestion(userId, questionId),
    getOwnedSubject(userId, subjectId),
    loadSources(userId, subjectId),
  ]);
  const { summary } = await loadSummary(userId, subject, time);
  return { question: presentQuestion(question, { today: time.today, examDay: examDayOf(subject), materials }), course: summary };
}

const storeAttempt = async (attempt) => {
  const { owner, question, day, ...fields } = attempt;
  const write = () => RecallAttempt.updateOne({ question, day }, { $set: fields, $setOnInsert: { owner } }, { upsert: true, runValidators: true });
  try {
    await write();
  } catch (err) {
    // 11000: a double click created the same day's attempt a moment ago; now it can be replaced.
    if (err?.code !== 11000) throw err;
    await write();
  }
};

const recallLocks = new Map();
const withRecallLock = async (key, task) => {
  const prev = recallLocks.get(key) ?? Promise.resolve();
  const next = prev.catch(() => {}).then(task);
  recallLocks.set(key, next);
  try {
    return await next;
  } finally {
    if (recallLocks.get(key) === next) recallLocks.delete(key);
  }
};

/**
 * Saves an answer and the ideas the student found in it, and plans when the question returns. The ideas
 * are those the student has on the screen, so the match is not refreshed here. `self`: the student's own mark
 * ('none' | 'part' | 'full') for a question without a slide to compare with.
 */
export const saveAttempt = (userId, questionId, { answer, ticked = [], self = null, tz }) =>
  withRecallLock(`${userId}:${questionId}`, async () => {
    const time = clock(tz);
    let question = await findQuestion(userId, questionId);
    if (coverage(question) === 'pending') {
      await refreshQuietly(userId, question.subject);
      question = await findQuestion(userId, questionId);
      if (coverage(question) === 'pending') throw new ApiError(503, 'This question is still being compared with your slides. Try again in a moment.');
    }
    const [subject, materials] = await Promise.all([getOwnedSubject(userId, question.subject), loadSources(userId, question.subject)]);
    const ideas = ideasOf(plain(question), materials);
    if (!ideas.length && !self) throw ApiError.conflict('Your slides do not cover this question, so there is nothing to compare with.', 'QUESTION_NOT_COVERED');
    if (ticked.some((index) => index >= ideas.length)) throw ApiError.badRequest('ticked: This question has fewer ideas');

    const ownMark = answer.trim() ? self : 'none';
    const result = ideas.length ? resultOf({ answer, ticked, ideaCount: ideas.length }) : ownMark;
    const progress = applyResult(plainRecall(question), result, time.today);
    await storeAttempt({
      owner: question.owner,
      subject: question.subject,
      question: question._id,
      day: progress.lastDay,
      answer: answer.trim() ? answer : '',
      ticked: [...new Set(ticked)].sort((a, b) => a - b),
      ideaCount: ideas.length,
      result,
    });
    const saved = await ExamQuestion.findOneAndUpdate(
      { _id: question._id, owner: userId },
      { $set: { recall: { ...progress, answeredAt: new Date() } } },
      { returnDocument: 'after', runValidators: true },
    );
    if (!saved) {
      // Deleted in another tab while the answer was being saved.
      await RecallAttempt.deleteMany({ question: question._id });
      throw ApiError.notFound('Exam question not found');
    }

    const examDay = examDayOf(subject);
    const { questions } = await loadSummary(userId, subject, time);
    const { done, next } = todayOf(questions, { today: time.today, examDay });
    const dayFinished = done.length >= DAILY_TARGET || !next.length;
    await recordAnswer(userId, progress.lastDay, { subject: String(subject._id), dayFinished });
    const presented = presentQuestion(saved, { today: time.today, examDay, materials });
    return { question: presented, result, returnsIn: presented.returnsIn, dayFinished };
  });

// ---------------------------------------------------------------------------
// The day before the exam
// ---------------------------------------------------------------------------

const LAST_DAY_TOPICS = 5;
const OPEN_ORDER = { none: 0, part: 1, once: 2 };

/**
 * One page for the last day: every question that is not known yet, with its ideas (never answered or wrong
 * first), the open questions the slides do not cover, and the topics that went worst in practice.
 */
export async function getLastDay(userId, subjectId, { tz } = {}) {
  const time = clock(tz);
  const { questions, summary, examDay } = await loadCourse(userId, subjectId, time);
  const [materials, mastery, topics] = await Promise.all([
    loadSources(userId, subjectId),
    getSubjectMastery(userId, subjectId, { checkOwner: false }),
    Topic.find({ owner: userId, subject: subjectId }).select({ title: 1, summary: 1, 'keyTerms.term': 1 }).lean(),
  ]);
  const byId = new Map(topics.map((topic) => [String(topic._id), topic]));
  const rows = questions.map((question) => presentQuestion(question, { today: time.today, examDay, materials }));
  return {
    course: summary,
    open: rows.filter((row) => !row.uncovered && row.state in OPEN_ORDER).sort((a, b) => OPEN_ORDER[a.state] - OPEN_ORDER[b.state] || a.order - b.order),
    gaps: rows.filter((row) => row.uncovered && row.state !== 'known'),
    weakTopics: sortWeakestFirst(mastery.topics.filter((topic) => topic.level === 'weak' || topic.level === 'developing'))
      .slice(0, LAST_DAY_TOPICS)
      .map(({ topicId, mastery: value }) => {
        const topic = byId.get(String(topicId));
        return { id: String(topicId), title: topic?.title ?? '', summary: topic?.summary ?? '', keyTerms: (topic?.keyTerms ?? []).slice(0, 5).map(({ term }) => term), mastery: value };
      }),
    topicCount: topics.length,
  };
}

// ---------------------------------------------------------------------------
// Suggested and own questions
// ---------------------------------------------------------------------------

export async function getSuggestions(userId, subjectId, topicIds = null) {
  await getOwnedSubject(userId, subjectId, { _id: 1 });
  const scope = { owner: userId, subject: subjectId };
  const [topics, questions, existing] = await Promise.all([
    Topic.find(scope).select({ title: 1, summary: 1, keyTerms: 1, isSupplementary: 1, order: 1 }).sort({ order: 1 }).lean(),
    Question.find({ ...scope, type: 'open' }).select({ topic: 1, type: 1, prompt: 1 }).sort({ _id: 1 }).lean(),
    ExamQuestion.find(scope).select({ text: 1, parts: 1 }).lean(),
  ]);
  const wanted = topicIds && new Set(topicIds.map(String));
  return buildSuggestions({ topics: wanted ? topics.filter((topic) => wanted.has(String(topic._id))) : topics, questions, existing });
}

/**
 * The first study pack of a subject also gives it questions, so that the student can begin at once; `topicIds`: only from these topics,
 * which a later file brought. A subject with a list of its own (lecturer's or student's) gets none. Never throws.
 */
export async function addFirstQuestions(userId, subjectId, topicIds = null) {
  try {
    const origins = await ExamQuestion.distinct('origin', { owner: userId, subject: subjectId });
    if (topicIds ? origins.some((origin) => origin !== 'suggested') : origins.length) return;
    const items = await getSuggestions(userId, subjectId, topicIds);
    if (!items.length) return;
    const added = await addQuestions(userId, subjectId, { items, origin: 'suggested' });
    // Made from the slides, but no slide was found for it: not worth asking.
    const useless = added.filter((question) => question.uncovered).map((question) => question.id);
    if (useless.length && useless.length < added.length) {
      await ExamQuestion.deleteMany({ owner: userId, _id: mongoose.trusted({ $in: useless }) });
    }
  } catch (err) {
    logger.warn('Could not add the first questions of a subject', { subjectId: String(subjectId), error: err.message });
  }
}

/** Adds questions the student chose or wrote; those already in the list are left out. */
export async function addQuestions(userId, subjectId, { items, origin }) {
  const subject = await getOwnedSubject(userId, subjectId);
  const scope = { owner: userId, subject: subjectId };
  const existing = await ExamQuestion.find(scope).select({ text: 1, order: 1 }).lean();
  const seen = new Set(existing.map((question) => dedupeKey(question.text)));
  const fresh = items.filter(({ text }) => {
    const key = dedupeKey(text);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  if (!fresh.length) return [];
  if (existing.length + fresh.length > MAX_EXAM_QUESTIONS_PER_SUBJECT) {
    throw ApiError.conflict(`A subject can hold up to ${MAX_EXAM_QUESTIONS_PER_SUBJECT} exam questions. Remove some first.`, 'EXAM_QUESTION_LIMIT');
  }
  const start = existing.reduce((max, question) => Math.max(max, question.order + 1), 0);
  const created = await ExamQuestion.insertMany(
    fresh.map(({ text, group }, i) => ({ owner: userId, subject: subject._id, order: start + i, text, group: group || null, origin })),
  );
  await refreshQuietly(userId, subjectId);
  const questions = await ExamQuestion.find({ ...scope, _id: mongoose.trusted({ $in: created.map((doc) => doc._id) }) }).sort({ order: 1, _id: 1 });
  const { today } = clock();
  return questions.map((question) => presentQuestion(question, { today, examDay: examDayOf(subject) }));
}
