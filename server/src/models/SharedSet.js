import mongoose from 'mongoose';
import { toJSONPlugin } from './plugins/toJSON.js';

export const SHARED_ITEM_KINDS = Object.freeze(['mcq', 'open', 'outline']);
export const SHARED_SET_MAX_ITEMS = 100;

const sharedItemSchema = new mongoose.Schema(
  {
    kind: { type: String, enum: SHARED_ITEM_KINDS, required: true },
    topicTitle: { type: String, default: '', maxlength: 300 },
    prompt: { type: String, required: true, maxlength: 4000 },
    // mcq
    options: { type: [{ type: String, maxlength: 2000 }], default: [] },
    correctOptionIndex: { type: Number, min: 0, default: null },
    // mcq / open
    modelAnswer: { type: String, default: '', maxlength: 8000 },
    explanation: { type: String, default: '', maxlength: 8000 },
    // outline (exam-question outline): sub-questions, key terms and answer points — no file/slide sources
    parts: { type: [{ type: String, maxlength: 800 }], default: [] },
    keyTerms: {
      type: [new mongoose.Schema({ term: { type: String, maxlength: 200 }, definition: { type: String, maxlength: 2000 } }, { _id: false })],
      default: [],
    },
    points: {
      type: [new mongoose.Schema({ text: { type: String, maxlength: 2000 }, kind: { type: String, maxlength: 20 } }, { _id: false })],
      default: [],
    },
  },
  { _id: false },
);

/**
 * A snapshot copy of practice questions / exam-question outlines that a member explicitly published
 * into a group (W3 #13). It never references the sharer's materials, notes or highlights; the only
 * back-reference (sourceSubject) is dropped when that subject is deleted — the snapshot stays.
 */
const sharedSetSchema = new mongoose.Schema(
  {
    group: { type: mongoose.Schema.Types.ObjectId, ref: 'StudyGroup', required: true },
    sharedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    sharedByName: { type: String, required: true, maxlength: 80 },
    title: { type: String, required: true, trim: true, minlength: 2, maxlength: 120 },
    description: { type: String, trim: true, maxlength: 500, default: '' },
    sourceSubject: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', default: null },
    sourceSubjectName: { type: String, maxlength: 120, default: '' },
    language: { type: String, default: 'en', maxlength: 5 },
    items: { type: [sharedItemSchema], default: [] },
    counts: {
      mcq: { type: Number, default: 0 },
      open: { type: Number, default: 0 },
      outline: { type: Number, default: 0 },
    },
  },
  { timestamps: true },
);

sharedSetSchema.index({ group: 1, createdAt: -1 });
sharedSetSchema.index({ sharedBy: 1 });
sharedSetSchema.index({ sourceSubject: 1 });
sharedSetSchema.plugin(toJSONPlugin);

export const SharedSet = mongoose.models.SharedSet || mongoose.model('SharedSet', sharedSetSchema);
