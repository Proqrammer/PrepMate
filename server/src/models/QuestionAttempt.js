import mongoose from 'mongoose';
import { toJSONPlugin } from './plugins/toJSON.js';

/**
 * One self-check of a practice question in the Questions tab (outside mock exams). Feeds the
 * per-topic mastery estimate together with graded mock-exam answers.
 */
const questionAttemptSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    subject: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', required: true },
    question: { type: mongoose.Schema.Types.ObjectId, ref: 'Question', default: null },
    topic: { type: mongoose.Schema.Types.ObjectId, ref: 'Topic', default: null },
    // Snapshot so the attempt can be re-linked by title after the notes are regenerated.
    topicTitle: { type: String, default: '', maxlength: 300 },
    type: { type: String, enum: ['mcq', 'open'], required: true },
    // 0..10. MCQ: 10 or 0 (checked on the server). Open: the student's self-assessment (10/5/0).
    score: { type: Number, min: 0, max: 10, required: true },
    selfAssessment: { type: String, enum: ['knew', 'partly', 'missed', null], default: null },
    // A repeat of the same question within a few minutes (e.g. "Try again" after seeing the answer)
    // counts much less towards mastery.
    retry: { type: Boolean, default: false },
  },
  { timestamps: true },
);

questionAttemptSchema.index({ owner: 1, subject: 1, createdAt: -1 });
questionAttemptSchema.plugin(toJSONPlugin);

export const QuestionAttempt =
  mongoose.models.QuestionAttempt || mongoose.model('QuestionAttempt', questionAttemptSchema);
