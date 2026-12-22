import mongoose from 'mongoose';
import { toJSONPlugin } from './plugins/toJSON.js';

export const JOB_PARTS = ['notes', 'questions', 'plan'];

const jobSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    subject: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', required: true },
    type: { type: String, enum: ['generate'], default: 'generate' },
    parts: { type: [{ type: String, enum: JOB_PARTS }], default: () => [...JOB_PARTS] },
    // Regenerating notes: keep the student's edited topics (feature #5) or replace everything.
    keepEdits: { type: Boolean, default: true },
    // IANA time zone of the student: the study plan starts on their today, not on the UTC day.
    tz: { type: String, default: null, maxlength: 64 },
    status: { type: String, enum: ['queued', 'running', 'completed', 'failed'], default: 'queued' },
    progress: { type: Number, min: 0, max: 100, default: 0 },
    // Human-readable current step, e.g. "Reading materials (2/5)".
    step: { type: String, default: 'Waiting in queue', maxlength: 300 },
    error: { type: String, default: null, maxlength: 2000 },
    result: {
      topics: { type: Number, default: 0 },
      questions: { type: Number, default: 0 },
      planDays: { type: Number, default: 0 },
      // R3-C (AI_MODE=hybrid): what happened to the local-AI enhancement after this generation.
      enhancement: { type: String, enum: ['queued', 'skipped', 'off', null], default: undefined },
      enhancementNote: { type: String, maxlength: 1000 },
    },
    startedAt: { type: Date, default: null },
    finishedAt: { type: Date, default: null },
    // true while the job is queued/running, removed ($unset) when it completes or fails. Backs the
    // partial unique index below: at most one active generation job per subject.
    active: { type: Boolean, default: undefined },
  },
  { timestamps: true },
);

jobSchema.index({ subject: 1, createdAt: -1 });
jobSchema.index({ status: 1, createdAt: 1 });
// Declared last: servers without partial-index support (e.g. FerretDB 1.x) reject only this one,
// and the service-level pre-check still prevents most duplicates there.
jobSchema.index(
  { subject: 1 },
  { name: 'one_active_job_per_subject', unique: true, partialFilterExpression: { active: true } },
);
jobSchema.plugin(toJSONPlugin);

export const Job = mongoose.models.Job || mongoose.model('Job', jobSchema);
