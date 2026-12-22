import mongoose from 'mongoose';
import { toJSONPlugin } from './plugins/toJSON.js';

/**
 * Per-subject flashcard deck: scheduler settings (missing values fall back to DEFAULT_SETTINGS in
 * services/flashcards/scheduler.js) and the fingerprint of the study pack the cards were last synced with.
 */
const flashcardDeckSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    subject: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', required: true },
    settings: {
      newPerDay: { type: Number, min: 0, max: 9999 },
      reviewsPerDay: { type: Number, min: 0, max: 99999 },
      learningSteps: { type: [Number], default: undefined },
      relearningSteps: { type: [Number], default: undefined },
      graduatingInterval: { type: Number, min: 1 },
      easyInterval: { type: Number, min: 1 },
      maximumInterval: { type: Number, min: 1 },
      startingEase: { type: Number, min: 1.3 },
      easyBonus: { type: Number, min: 1 },
      leechThreshold: { type: Number, min: 0 },
    },
    sourceFingerprint: { type: String, default: '' },
    syncedAt: { type: Date, default: null },
  },
  { timestamps: true, minimize: false },
);

flashcardDeckSchema.index({ owner: 1, subject: 1 }, { unique: true });
flashcardDeckSchema.plugin(toJSONPlugin);

export const FlashcardDeck = mongoose.models.FlashcardDeck || mongoose.model('FlashcardDeck', flashcardDeckSchema);
