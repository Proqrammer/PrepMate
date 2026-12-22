import mongoose from 'mongoose';
import { toJSONPlugin } from './plugins/toJSON.js';

/**
 * Ticked study-plan tasks of one subject, stored on the server so progress is the same on every
 * device. Tasks are keyed `"<dayIndex>:<taskIndex>"` within the plan version they were ticked in;
 * a regenerated plan (new `generatedAt`) starts with no ticks.
 */
const planProgressSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    subject: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', required: true },
    // ISO timestamp of StudyPlan.generatedAt the ticks belong to.
    planVersion: { type: String, default: '', maxlength: 40 },
    // key -> when it was ticked (null when imported from the browser without a date).
    done: { type: Map, of: Date, default: () => new Map() },
  },
  { timestamps: true },
);

planProgressSchema.index({ owner: 1, subject: 1 }, { unique: true });
planProgressSchema.plugin(toJSONPlugin);

export const PlanProgress = mongoose.models.PlanProgress || mongoose.model('PlanProgress', planProgressSchema);
