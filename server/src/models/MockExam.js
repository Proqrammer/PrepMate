import mongoose from 'mongoose';
import { toJSONPlugin } from './plugins/toJSON.js';

// Items are snapshots of questions so a mock exam stays intact if questions are regenerated.
const mockItemSchema = new mongoose.Schema(
  {
    question: { type: mongoose.Schema.Types.ObjectId, ref: 'Question', default: null },
    topic: { type: mongoose.Schema.Types.ObjectId, ref: 'Topic', default: null },
    // Title of the topic when the exam was created: re-links the item to the new topic with the same
    // title after the notes are regenerated (topic ids change), for weak-topic tracking.
    topicTitle: { type: String, default: '', maxlength: 300 },
    type: { type: String, enum: ['mcq', 'open'], required: true },
    prompt: { type: String, required: true },
    options: { type: [String], default: [] },
    correctOptionIndex: { type: Number, default: null },
    modelAnswer: { type: String, default: '' },
    explanation: { type: String, default: '' },
    // Student response
    answer: { type: String, default: null, maxlength: 10000 },
    selectedOptionIndex: { type: Number, default: null },
    score: { type: Number, min: 0, max: 10, default: null },
    feedback: { type: String, default: '' },
    answeredAt: { type: Date, default: null },
    // Exam mode only: when the (not yet graded) response was last saved. Graded at finish.
    savedAt: { type: Date, default: null },
    // Set while an open answer is being graded by the AI (claim against double submission);
    // a claim older than a few minutes is considered abandoned.
    gradingAt: { type: Date, default: null },
  },
  { _id: false },
);

const mockExamSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    subject: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', required: true },
    status: { type: String, enum: ['in_progress', 'completed'], default: 'in_progress' },
    items: { type: [mockItemSchema], default: [] },
    // Average of item scores on a 0-10 scale, one decimal. Set when finished.
    totalScore: { type: Number, min: 0, max: 10, default: null },
    startedAt: { type: Date, default: Date.now },
    completedAt: { type: Date, default: null },
    // 'practice': graded answer by answer (original behaviour). 'exam': timed simulation, answers can
    // be changed until submission, everything is graded at the end; the server enforces `deadline`.
    mode: { type: String, enum: ['practice', 'exam'], default: 'practice' },
    // How the questions were chosen: all topics, selected topics, weighted to the weakest topics, or past mistakes.
    focus: { type: String, enum: ['all', 'topics', 'weak', 'mistakes'], default: 'all' },
    focusTopics: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Topic' }],
    timeLimitSec: { type: Number, min: 0, default: null },
    deadline: { type: Date, default: null },
    // true when an exam-mode attempt was submitted because the time ran out.
    autoSubmitted: { type: Boolean, default: false },
    // Claim held while an exam-mode attempt is being graded (blocks late saves and double finishes).
    finishingAt: { type: Date, default: null },
  },
  { timestamps: true },
);

mockExamSchema.index({ subject: 1, createdAt: -1 });
mockExamSchema.index({ owner: 1, mode: 1, status: 1, deadline: 1 });
mockExamSchema.plugin(toJSONPlugin);

export const MockExam = mongoose.models.MockExam || mongoose.model('MockExam', mockExamSchema);
