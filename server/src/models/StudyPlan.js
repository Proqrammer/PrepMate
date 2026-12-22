import mongoose from 'mongoose';
import { toJSONPlugin } from './plugins/toJSON.js';

const planDaySchema = new mongoose.Schema(
  {
    date: { type: Date, required: true },
    title: { type: String, required: true, maxlength: 300 },
    topics: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Topic' }],
    tasks: { type: [String], default: [] },
    minutes: { type: Number, min: 0, default: 60 },
    kind: { type: String, enum: ['learn', 'review', 'mock', 'rest'], default: 'learn' },
  },
  { _id: false },
);

const studyPlanSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    // One plan per subject; regenerating replaces it.
    subject: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', required: true, unique: true },
    examDate: { type: Date, default: null },
    days: { type: [planDaySchema], default: [] },
    tips: { type: [String], default: [] },
    generatedAt: { type: Date, default: Date.now },
    // Last automatic change (open tasks moved, new exam date) and how many tasks were moved.
    rescheduledAt: { type: Date, default: null },
    movedTasks: { type: Number, default: 0 },
  },
  { timestamps: true },
);

studyPlanSchema.plugin(toJSONPlugin);

export const StudyPlan = mongoose.models.StudyPlan || mongoose.model('StudyPlan', studyPlanSchema);
