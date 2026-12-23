import mongoose from 'mongoose';
import { toJSONPlugin } from './plugins/toJSON.js';

/**
 * Review log (one entry per answer), like Anki's revlog: drives the daily new/review limits,
 * retention statistics and undo. `previous` holds the card's scheduling fields before the answer.
 */
const flashcardReviewSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    subject: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', required: true },
    card: { type: mongoose.Schema.Types.ObjectId, ref: 'Flashcard', required: true },
    topic: { type: mongoose.Schema.Types.ObjectId, ref: 'Topic', default: null },
    rating: { type: Number, required: true, min: 1, max: 4 },
    // Card state before the answer: new | learning | review | relearning.
    kind: { type: String, enum: ['new', 'learning', 'review', 'relearning'], required: true },
    intervalBefore: { type: Number, default: 0 },
    intervalAfter: { type: Number, default: 0 },
    easeAfter: { type: Number, default: 0 },
    durationMs: { type: Number, default: 0, min: 0 },
    reviewedAt: { type: Date, required: true },
    previous: { type: mongoose.Schema.Types.Mixed, default: null },
  },
  { timestamps: false },
);

flashcardReviewSchema.index({ owner: 1, subject: 1, reviewedAt: -1 });
flashcardReviewSchema.index({ owner: 1, reviewedAt: -1 }); // goal of the day, progress and leaderboard: all subjects
flashcardReviewSchema.index({ card: 1, reviewedAt: -1 });
flashcardReviewSchema.plugin(toJSONPlugin);

export const FlashcardReview =
  mongoose.models.FlashcardReview || mongoose.model('FlashcardReview', flashcardReviewSchema);
