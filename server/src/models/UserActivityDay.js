import mongoose from 'mongoose';
import { toJSONPlugin } from './plugins/toJSON.js';

/**
 * One document per user and UTC day on which the user was active (W3 #14, admin "active users" chart).
 * Written together with User.lastActiveAt (at most once per hour). Deleted with the account.
 */
const userActivityDaySchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    day: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    createdAt: { type: Date, default: Date.now },
  },
  { timestamps: false },
);

userActivityDaySchema.index({ user: 1, day: 1 }, { unique: true });
userActivityDaySchema.index({ day: 1 });
userActivityDaySchema.plugin(toJSONPlugin);

export const UserActivityDay = mongoose.models.UserActivityDay || mongoose.model('UserActivityDay', userActivityDaySchema);
