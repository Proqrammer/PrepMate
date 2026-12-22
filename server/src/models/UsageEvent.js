import mongoose from 'mongoose';

/** Milestones counted in the app's own database (no outside tracker). */
export const USAGE_EVENTS = Object.freeze(['setup_finished', 'first_answer', 'day_finished', 'returned', 'list_shared']);

/** One milestone of one user on one day. `meta` holds ids and small numbers only, never texts. */
const usageEventSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    name: { type: String, enum: USAGE_EVENTS, required: true },
    day: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    meta: { type: mongoose.Schema.Types.Mixed, default: undefined },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

usageEventSchema.index({ owner: 1, name: 1, day: 1 }, { unique: true });
usageEventSchema.index({ name: 1 });

export const UsageEvent = mongoose.models.UsageEvent || mongoose.model('UsageEvent', usageEventSchema);
