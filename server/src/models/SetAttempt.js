import mongoose from 'mongoose';
import { toJSONPlugin } from './plugins/toJSON.js';

const attemptItemSchema = new mongoose.Schema(
  {
    // Index of the item in SharedSet.items; the item content is copied so the attempt survives set deletion.
    setIndex: { type: Number, required: true, min: 0 },
    kind: { type: String, enum: ['mcq', 'open', 'outline'], required: true },
    topicTitle: { type: String, default: '' },
    prompt: { type: String, required: true },
    options: { type: [String], default: [] },
    correctOptionIndex: { type: Number, default: null },
    modelAnswer: { type: String, default: '' },
    explanation: { type: String, default: '' },
    parts: { type: [String], default: [] },
    points: { type: [new mongoose.Schema({ text: String, kind: String }, { _id: false })], default: [] },
    answer: { type: String, default: null, maxlength: 10000 },
    selectedOptionIndex: { type: Number, default: null },
    selfAssessment: { type: String, enum: ['knew', 'partly', 'missed', null], default: null },
    score: { type: Number, min: 0, max: 10, default: null },
    feedback: { type: String, default: '' },
    answeredAt: { type: Date, default: null },
  },
  { _id: false },
);

/** A member's practice run of a shared question set (W3 #13). Owner-scoped like MockExam. */
const setAttemptSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    group: { type: mongoose.Schema.Types.ObjectId, ref: 'StudyGroup', required: true },
    set: { type: mongoose.Schema.Types.ObjectId, ref: 'SharedSet', required: true },
    setTitle: { type: String, default: '', maxlength: 120 },
    language: { type: String, default: 'en', maxlength: 5 },
    status: { type: String, enum: ['in_progress', 'completed'], default: 'in_progress' },
    items: { type: [attemptItemSchema], default: [] },
    totalScore: { type: Number, min: 0, max: 10, default: null },
    startedAt: { type: Date, default: Date.now },
    completedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

setAttemptSchema.index({ set: 1, owner: 1, createdAt: -1 });
setAttemptSchema.index({ group: 1 });
setAttemptSchema.plugin(toJSONPlugin);

export const SetAttempt = mongoose.models.SetAttempt || mongoose.model('SetAttempt', setAttemptSchema);
