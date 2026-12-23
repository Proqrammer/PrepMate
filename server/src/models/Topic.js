import mongoose from 'mongoose';
import { toJSONPlugin } from './plugins/toJSON.js';

const keyTermSchema = new mongoose.Schema(
  {
    term: { type: String, required: true, trim: true, maxlength: 200 },
    definition: { type: String, required: true, trim: true, maxlength: 2000 },
  },
  { _id: false },
);

/** Fields the student can edit (Topic.editedFields). */
export const EDITABLE_FIELDS = ['title', 'summary', 'explanation', 'keyPoints', 'keyTerms', 'examples'];

const topicSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    subject: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', required: true },
    order: { type: Number, required: true, min: 0 },
    title: { type: String, required: true, trim: true, maxlength: 300 },
    summary: { type: String, default: '', maxlength: 2000 },
    // Markdown, written in the subject's explanation language with English terms in parentheses.
    explanation: { type: String, default: '', maxlength: 60000 },
    keyPoints: { type: [String], default: [] },
    keyTerms: { type: [keyTermSchema], default: [] },
    examples: { type: [String], default: [] },
    // true when the topic (or most of its content) is NOT covered by the uploaded materials.
    isSupplementary: { type: Boolean, default: false },
    // What the model could not find in the materials (shown as a warning to the student).
    missingInfo: { type: String, default: '', maxlength: 3000 },
    sourceMaterials: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Material' }],
    // Where each statement comes from: `files` and one "<hash of its beginning>.<file index>.<slide or
    // page>" per statement (see services/local/sourceKey.js).
    sources: {
      type: new mongoose.Schema(
        {
          files: { type: [new mongoose.Schema({ material: { type: mongoose.Schema.Types.ObjectId, ref: 'Material' }, name: { type: String, maxlength: 255 } }, { _id: false })], default: [] },
          items: { type: [String], default: [] },
        },
        { _id: false },
      ),
      default: undefined,
    },

    // --- Notes editing (feature #5). keyPoints/keyTerms/examples above always hold what is shown
    // (hidden items removed, own items included), so every consumer reads the student's version.
    // true when the student changed the content (title, summary, explanation or a list).
    editedByUser: { type: Boolean, default: false },
    editedFields: { type: [{ type: String, enum: EDITABLE_FIELDS }], default: [] },
    // Items the student hid (restorable). Key terms keep their definitions.
    hidden: {
      type: new mongoose.Schema(
        {
          keyPoints: { type: [String], default: [] },
          keyTerms: { type: [keyTermSchema], default: [] },
          examples: { type: [String], default: [] },
        },
        { _id: false },
      ),
      default: () => ({}),
    },
    // Items the student added (texts of key points / terms present in keyPoints / keyTerms).
    own: {
      type: new mongoose.Schema(
        {
          keyPoints: { type: [String], default: [] },
          keyTerms: { type: [String], default: [] },
          examples: { type: [String], default: [] },
        },
        { _id: false },
      ),
      default: () => ({}),
    },
    // Generated values of text fields the student changed (for "restore generated version" and to
    // match the topic by its generated title after regeneration).
    original: {
      type: new mongoose.Schema(
        {
          title: { type: String, maxlength: 300 },
          summary: { type: String, maxlength: 2000 },
          explanation: { type: String, maxlength: 60000 },
        },
        { _id: false },
      ),
      default: undefined,
    },
    // The student put the topics in their own order (kept by "Keep my edits" regeneration).
    orderedByUser: { type: Boolean, default: false },
    // Kept by "Keep my edits" although the latest generation has no matching topic.
    keptFromPrevious: { type: Boolean, default: false },
  },
  { timestamps: true },
);

topicSchema.index({ subject: 1, order: 1 });
topicSchema.index({ owner: 1, subject: 1, order: 1 });
topicSchema.plugin(toJSONPlugin);

export const Topic = mongoose.models.Topic || mongoose.model('Topic', topicSchema);
