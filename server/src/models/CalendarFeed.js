import mongoose from 'mongoose';
import { toJSONPlugin } from './plugins/toJSON.js';

/**
 * Private calendar subscription link (R3-1): GET /calendar/<token>.ics serves the study plan and
 * exam dates without a login so Google / Outlook / Apple Calendar can poll it. Only the SHA-256
 * hash of the random token is stored; the link is shown once when created. One feed per scope:
 * `subject: null` = all subjects of the owner, otherwise one subject.
 */
const calendarFeedSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    subject: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', default: null },
    tokenHash: { type: String, required: true, unique: true, private: true },
    // First characters of the token, so the student can tell links apart ("…/aB3x…").
    tokenHint: { type: String, default: '', maxlength: 8 },
    // Time zone of the browser that made the link: decides which day is "today" for the plan.
    tz: { type: String, default: null, maxlength: 64 },
    lastUsedAt: { type: Date, default: null },
    useCount: { type: Number, default: 0 },
  },
  { timestamps: true },
);

calendarFeedSchema.index({ owner: 1, subject: 1 });
calendarFeedSchema.plugin(toJSONPlugin);

export const CalendarFeed = mongoose.models.CalendarFeed || mongoose.model('CalendarFeed', calendarFeedSchema);
