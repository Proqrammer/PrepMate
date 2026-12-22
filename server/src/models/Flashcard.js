import mongoose from 'mongoose';
import { toJSONPlugin } from './plugins/toJSON.js';

export const FLASHCARD_KINDS = Object.freeze(['term', 'question', 'custom']);
export const FLASHCARD_STATES = Object.freeze(['new', 'learning', 'review', 'relearning']);

const sourceSchema = new mongoose.Schema(
  {
    kind: { type: String, enum: FLASHCARD_KINDS, required: true },
    // Topic (key terms) or Question the card was derived from; null for custom cards.
    ref: { type: mongoose.Schema.Types.ObjectId, default: null },
    // Stable identity across regenerations: "term:<normalised term>", "q:<hash>", "custom:<id>".
    key: { type: String, required: true, maxlength: 300 },
  },
  { _id: false },
);

/**
 * One flashcard and its spaced-repetition state (SM-2, see services/flashcards/scheduler.js).
 * Cards derived from the study pack are kept in sync with it; custom cards are the student's own.
 */
const flashcardSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    subject: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', required: true },
    topic: { type: mongoose.Schema.Types.ObjectId, ref: 'Topic', default: null },
    // Kept so cards can be re-linked by title after regeneration and shown without a lookup.
    topicTitle: { type: String, default: '', maxlength: 300 },
    source: { type: sourceSchema, required: true },
    questionType: { type: String, enum: ['mcq', 'open', null], default: null },
    front: { type: String, required: true, trim: true, maxlength: 4000 },
    back: { type: String, required: true, trim: true, maxlength: 8000 },
    // Order of new cards (course order: topic, then terms before questions).
    position: { type: Number, default: 0 },

    state: { type: String, enum: FLASHCARD_STATES, default: 'new' },
    step: { type: Number, default: 0, min: 0 },
    ease: { type: Number, default: 2.5 },
    intervalDays: { type: Number, default: 0, min: 0 },
    repetitions: { type: Number, default: 0, min: 0 },
    reviewCount: { type: Number, default: 0, min: 0 },
    lapses: { type: Number, default: 0, min: 0 },
    due: { type: Date, default: null },
    lastReviewedAt: { type: Date, default: null },
    suspended: { type: Boolean, default: false },
    leech: { type: Boolean, default: false },
    // The source disappeared after a regeneration: hidden everywhere, history kept in case it returns.
    orphaned: { type: Boolean, default: false },
  },
  { timestamps: true },
);

flashcardSchema.index({ owner: 1, subject: 1, 'source.key': 1 }, { unique: true });
flashcardSchema.index({ owner: 1, subject: 1, state: 1, due: 1 });
flashcardSchema.plugin(toJSONPlugin);

export const Flashcard = mongoose.models.Flashcard || mongoose.model('Flashcard', flashcardSchema);
