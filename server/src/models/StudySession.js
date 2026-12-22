import mongoose from 'mongoose';
import { toJSONPlugin } from './plugins/toJSON.js';

/**
 * A completed Pomodoro focus session (feature #12b, agent W2-B). Recorded by the header timer when a
 * focus phase ends; optionally linked to a subject. `clientId` (generated in the browser) makes the
 * POST idempotent, so a retried or offline-queued request never counts twice.
 */
const studySessionSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    subject: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', default: null },
    clientId: { type: String, required: true, maxlength: 64 },
    kind: { type: String, enum: ['focus'], default: 'focus' },
    startedAt: { type: Date, required: true },
    durationMin: { type: Number, required: true, min: 1, max: 180 },
  },
  { timestamps: true },
);

studySessionSchema.index({ owner: 1, clientId: 1 }, { unique: true });
studySessionSchema.index({ owner: 1, startedAt: -1 });
studySessionSchema.plugin(toJSONPlugin);

export const StudySession = mongoose.models.StudySession || mongoose.model('StudySession', studySessionSchema);
