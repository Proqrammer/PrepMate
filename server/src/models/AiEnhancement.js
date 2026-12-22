import mongoose from 'mongoose';
import { toJSONPlugin } from './plugins/toJSON.js';

/**
 * R3-C: the latest local-AI enhancement run of a subject (one document per subject, replaced by
 * every new run): translation of the notes and glossary and simple explanations, done by Ollama in
 * the background after a generation or on "Translate now". The study pack never waits for it.
 */
export const ENHANCEMENT_STATUSES = Object.freeze([
  'queued',
  'running',
  'completed', // everything done (or already up to date)
  'partial', // finished, some topics failed
  'failed', // nothing could be done (e.g. Ollama stopped answering)
  'skipped', // local AI not available when the run should start
  'cancelled', // the student pressed Skip, or a new generation started
  'interrupted', // the server restarted while it ran (finished topics are kept)
]);
export const ACTIVE_ENHANCEMENT_STATUSES = Object.freeze(['queued', 'running']);

const aiEnhancementSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    subject: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', required: true },
    job: { type: mongoose.Schema.Types.ObjectId, ref: 'Job', default: null },
    trigger: { type: String, enum: ['generation', 'manual'], default: 'manual' },
    language: { type: String, default: 'en', maxlength: 5 },
    status: { type: String, enum: ENHANCEMENT_STATUSES, default: 'queued' },
    phase: { type: String, enum: ['translate', 'glossary', 'simple', null], default: null },
    step: { type: String, default: '', maxlength: 300 },
    done: { type: Number, default: 0, min: 0 },
    total: { type: Number, default: 0, min: 0 },
    failed: { type: Number, default: 0, min: 0 },
    note: { type: String, default: '', maxlength: 1000 },
    model: { type: String, default: '', maxlength: 200 },
    queuedAt: { type: Date, default: Date.now },
    startedAt: { type: Date, default: null },
    finishedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

aiEnhancementSchema.index({ subject: 1 }, { unique: true });
aiEnhancementSchema.index({ status: 1, queuedAt: 1 });
aiEnhancementSchema.plugin(toJSONPlugin);

export const AiEnhancement = mongoose.models.AiEnhancement || mongoose.model('AiEnhancement', aiEnhancementSchema);
