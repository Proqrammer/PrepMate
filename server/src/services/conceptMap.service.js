/** Concept map (R3-4): topics ↔ key terms graph of one subject, computed locally (no AI). */
import { Question, Topic } from '../models/index.js';
import { loadExamQuestions, notesLanguage } from './cheatsheet.service.js';
import { getSubjectMastery } from './mastery.service.js';
import { runStudyAid } from './studyAids/runner.js';
import { getOwnedSubject } from './subject.service.js';

const TOPIC_FIELDS = { title: 1, order: 1, summary: 1, explanation: 1, keyPoints: 1, keyTerms: 1, examples: 1 };

export async function getConceptMap(userId, subjectId) {
  const subject = await getOwnedSubject(userId, subjectId, { name: 1 });
  const scope = { owner: userId, subject: subject._id };
  const [topics, questions, examQuestions, mastery] = await Promise.all([
    Topic.find(scope, TOPIC_FIELDS).sort({ order: 1 }).lean(),
    Question.find(scope, { topic: 1, prompt: 1, modelAnswer: 1 }).lean(),
    loadExamQuestions(userId, subjectId),
    getSubjectMastery(userId, subjectId, { checkOwner: false }),
  ]);
  const map = await runStudyAid('conceptMap', {
    topics,
    questions,
    examQuestions,
    mastery: new Map(mastery.topics.map((t) => [String(t.topicId), { level: t.level }])),
    lang: notesLanguage(topics),
  });
  return { subject: { id: String(subject._id), name: subject.name }, generatedAt: new Date().toISOString(), ...map };
}
