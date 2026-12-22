import mongoose from 'mongoose';
import { recordSetupFinished } from '../services/usageEvents.service.js';
import { toJSONPlugin } from './plugins/toJSON.js';
import { RecallAttempt } from './RecallAttempt.js';

export const EXAM_QUESTION_CONFIDENCE = ['not_ready', 'almost', 'ready'];
export const EXAM_QUESTION_MATCH = ['pending', 'strong', 'weak', 'none'];
export const EXAM_QUESTION_ORIGINS = ['lecturer', 'suggested', 'own'];
export const RECALL_PROGRESS_STATES = ['none', 'part', 'once', 'known'];
export const OUTLINE_POINT_KINDS = ['definition', 'explanation', 'example', 'list'];

const matchedTopicSchema = new mongoose.Schema(
  {
    topic: { type: mongoose.Schema.Types.ObjectId, ref: 'Topic', required: true },
    title: { type: String, default: '', maxlength: 300 },
    score: { type: Number, min: 0, default: 0 },
  },
  { _id: false },
);

const outlineSchema = new mongoose.Schema(
  {
    keyTerms: {
      type: [
        new mongoose.Schema(
          { term: { type: String, maxlength: 200 }, definition: { type: String, maxlength: 2000 } },
          { _id: false },
        ),
      ],
      default: [],
    },
    points: {
      type: [
        new mongoose.Schema(
          {
            text: { type: String, maxlength: 2000 },
            kind: { type: String, enum: OUTLINE_POINT_KINDS, default: 'explanation' },
            source: { type: String, maxlength: 400, default: '' },
          },
          { _id: false },
        ),
      ],
      default: [],
    },
    sources: {
      type: [
        new mongoose.Schema(
          {
            material: { type: String, maxlength: 300, default: '' },
            slides: { type: String, maxlength: 200, default: '' },
            topic: { type: mongoose.Schema.Types.ObjectId, ref: 'Topic', default: null },
            topicTitle: { type: String, maxlength: 300, default: '' },
          },
          { _id: false },
        ),
      ],
      default: [],
    },
  },
  { _id: false },
);

/**
 * Progress of answering the question from memory (services/recall/schedule.js). Days are 'YYYY-MM-DD' of
 * the student's calendar. Missing on questions that were never answered: defaults apply when reading.
 */
const progressFields = {
  state: { type: String, enum: RECALL_PROGRESS_STATES, default: 'none' },
  // Answered days in a row with every idea in the answer.
  goodDays: { type: Number, min: 0, default: 0 },
  lastDay: { type: String, default: null },
  dueOn: { type: String, default: null },
};
const recallSchema = new mongoose.Schema(
  {
    ...progressFields,
    answeredAt: { type: Date, default: null },
    // The progress before `lastDay`: answering again on that day starts from it.
    prev: { type: new mongoose.Schema(progressFields, { _id: false }), default: undefined },
  },
  { _id: false },
);

/**
 * One question of an official exam-question list (from the lecturer), mapped to the subject's
 * topics with an answer outline built from the student's own notes and materials.
 */
const examQuestionSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    subject: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', required: true },
    order: { type: Number, required: true, min: 0 },
    // Main line of the question ("Concept of a business design" / "What is equifinality …?").
    text: { type: String, required: true, trim: true, maxlength: 1500 },
    // Sub-questions / tasks that belong to it ("Define …", "Discuss …").
    parts: { type: [{ type: String, maxlength: 800 }], default: [] },
    // Grouping heading of the list ("Topic 1. The Influence of Systems in Leadership").
    group: { type: String, trim: true, maxlength: 200, default: null },
    // Material the list came from (role 'exam_questions'); null when pasted.
    sourceMaterial: { type: mongoose.Schema.Types.ObjectId, ref: 'Material', default: null },
    sourceName: { type: String, maxlength: 255, default: '' },
    // The lecturer's list, suggested from the slides, or written by the student.
    origin: { type: String, enum: EXAM_QUESTION_ORIGINS, default: 'lecturer' },
    recall: { type: recallSchema, default: undefined },

    matchedTopics: { type: [matchedTopicSchema], default: [] },
    matchStrength: { type: String, enum: EXAM_QUESTION_MATCH, default: 'pending' },
    outline: { type: outlineSchema, default: () => ({}) },
    relatedQuestions: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Question' }],
    // Fingerprint of the topics/materials/questions the match was computed from (staleness check).
    matchKey: { type: String, default: '', private: true },
    matchedAt: { type: Date, default: null },

    userAnswer: { type: String, default: '', maxlength: 20000 },
    confidence: { type: String, enum: [...EXAM_QUESTION_CONFIDENCE, null], default: null },
    practice: {
      attempts: { type: Number, min: 0, default: 0 },
      lastScore: { type: Number, min: 0, max: 10, default: null },
      bestScore: { type: Number, min: 0, max: 10, default: null },
      lastPracticedAt: { type: Date, default: null },
    },
  },
  { timestamps: true },
);

examQuestionSchema.index({ subject: 1, order: 1 });
examQuestionSchema.plugin(toJSONPlugin);

// Every way of deleting questions (one, a list, a subject, an account) takes the written answers along.
examQuestionSchema.pre(['deleteOne', 'deleteMany'], async function deleteAttempts() {
  const ids = await this.model.distinct('_id', this.getFilter());
  if (ids.length) await RecallAttempt.deleteMany({ question: mongoose.trusted({ $in: ids }) });
});

// Every way of adding questions (upload, paste, suggestions, a shared list) can finish the set-up.
examQuestionSchema.post('insertMany', async function countSetup(docs) {
  const [first] = docs;
  if (!first?.owner) return;
  const total = await this.countDocuments({ owner: first.owner, subject: first.subject });
  if (total === docs.length) await recordSetupFinished(first.owner, first.subject);
});

export const ExamQuestion = mongoose.models.ExamQuestion || mongoose.model('ExamQuestion', examQuestionSchema);
