import mongoose from 'mongoose';
import { toJSONPlugin } from './plugins/toJSON.js';

/**
 * One browser that gets the daily reminder while PrepMate is closed (services/push). The address and keys
 * come from the browser; only its own push service can deliver to it. `lastSentOn`: the student's day.
 */
const pushSubscriptionSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    endpoint: { type: String, required: true, unique: true, maxlength: 1000, private: true },
    keys: {
      p256dh: { type: String, required: true, maxlength: 200, private: true },
      auth: { type: String, required: true, maxlength: 100, private: true },
    },
    timeZone: { type: String, default: 'UTC', maxlength: 64 },
    lastSentOn: { type: String, default: null },
  },
  { timestamps: true },
);
pushSubscriptionSchema.plugin(toJSONPlugin);

export const PushSubscription = mongoose.models.PushSubscription || mongoose.model('PushSubscription', pushSubscriptionSchema);
