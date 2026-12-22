/** One-page cheat sheet (R3-3): loads the student's own notes and signals, ranks locally (no AI). */
import { ExamQuestion, Question, Topic, TopicNote } from '../models/index.js';
import { detectLanguage } from './local/text.js';
import { getSubjectMastery } from './mastery.service.js';
import { refreshMatches } from './examQuestion.service.js';
import { runStudyAid } from './studyAids/runner.js';
import { getOwnedSubject } from './subject.service.js';

const TOPIC_FIELDS = { title: 1, order: 1, summary: 1, explanation: 1, keyPoints: 1, keyTerms: 1, own: 1, isSupplementary: 1 };

/** Language of the materials (stems for matching follow the notes, not the explanation language). */
export const notesLanguage = (topics) =>
  detectLanguage(
    topics
      .slice(0, 12)
      .map((t) => `${t.summary ?? ''} ${(t.keyPoints ?? []).join(' ')}`)
      .join(' ')
      .slice(0, 6000),
  ).lang || 'en';

/** Exam questions with fresh topic matches (refresh failures fall back to the stored matches). */
export async function loadExamQuestions(userId, subjectId) {
  await refreshMatches(userId, subjectId).catch(() => {});
  return ExamQuestion.find(
    { owner: userId, subject: subjectId },
    { text: 1, parts: 1, matchedTopics: 1, matchStrength: 1, 'outline.keyTerms': 1, 'outline.points.text': 1 },
  ).lean();
}

export async function getCheatSheet(userId, subjectId) {
  const subject = await getOwnedSubject(userId, subjectId, { name: 1, examDate: 1, language: 1 });
  const scope = { owner: userId, subject: subject._id };
  const [topics, questions, examQuestions, mastery, notes] = await Promise.all([
    Topic.find(scope, TOPIC_FIELDS).sort({ order: 1 }).lean(),
    Question.find(scope, { topic: 1, prompt: 1, modelAnswer: 1, likelihood: 1 }).lean(),
    loadExamQuestions(userId, subjectId),
    getSubjectMastery(userId, subjectId, { checkOwner: false }),
    TopicNote.find(scope, { topic: 1, 'highlights.exact': 1 }).lean(),
  ]);
  const masteryByTopic = new Map(mastery.topics.map((t) => [String(t.topicId), { level: t.level, mastery: t.mastery }]));
  const sheet = await runStudyAid('cheatsheet', {
    topics,
    questions,
    examQuestions,
    mastery: masteryByTopic,
    notes,
    lang: notesLanguage(topics),
  });
  return {
    subject: { id: String(subject._id), name: subject.name, examDate: subject.examDate },
    generatedAt: new Date().toISOString(),
    ...sheet,
  };
}
