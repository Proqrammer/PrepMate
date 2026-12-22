import mongoose from 'mongoose';
import { toJSONPlugin } from './plugins/toJSON.js';

export const RECALL_RESULTS = Object.freeze(['none', 'part', 'full']);

/** What the student wrote for one exam question on one day; answering again that day replaces it. */
const recallAttemptSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    subject: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', required: true },
    question: { type: mongoose.Schema.Types.ObjectId, ref: 'ExamQuestion', required: true },
    // The student's own calendar day.
    day: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    answer: { type: String, default: '', maxlength: 20000 },
    ticked: { type: [Number], default: [] },
    ideaCount: { type: Number, min: 0, default: 0 },
    result: { type: String, enum: RECALL_RESULTS, required: true },
  },
  { timestamps: true },
);

recallAttemptSchema.index({ question: 1, day: 1 }, { unique: true });
recallAttemptSchema.index({ owner: 1, subject: 1, day: 1 });
recallAttemptSchema.plugin(toJSONPlugin);

export const RecallAttempt = mongoose.models.RecallAttempt || mongoose.model('RecallAttempt', recallAttemptSchema);
