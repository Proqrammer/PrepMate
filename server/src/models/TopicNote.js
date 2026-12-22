import mongoose from 'mongoose';
import { toJSONPlugin } from './plugins/toJSON.js';

export const HIGHLIGHT_COLORS = ['yellow', 'green', 'blue', 'pink'];

/**
 * A highlight stored as a W3C-style text-quote anchor (exact text plus a little context), so it can
 * be found again in the rendered explanation after small edits or a regeneration.
 */
const highlightSchema = new mongoose.Schema(
  {
    exact: { type: String, required: true, maxlength: 2000 },
    prefix: { type: String, default: '', maxlength: 64 },
    suffix: { type: String, default: '', maxlength: 64 },
    color: { type: String, enum: HIGHLIGHT_COLORS, default: 'yellow' },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: true },
);
highlightSchema.plugin(toJSONPlugin);

/**
 * The student's own notes and highlights for one topic (feature #5). Kept in their own collection
 * so a regeneration never touches them: they are re-linked to the new topic by title, or kept with
 * `topic: null` ("from an earlier version") when no topic matches.
 */
const topicNoteSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    subject: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', required: true },
    topic: { type: mongoose.Schema.Types.ObjectId, ref: 'Topic', default: null },
    // Title of the topic when last linked (re-linking after regeneration).
    topicTitle: { type: String, default: '', maxlength: 300 },
    // The topic's generated title (differs from topicTitle when the student renamed the topic).
    generatedTitle: { type: String, default: '', maxlength: 300 },
    body: { type: String, default: '', maxlength: 20000 },
    highlights: { type: [highlightSchema], default: [] },
  },
  { timestamps: true },
);

topicNoteSchema.index({ owner: 1, subject: 1, topic: 1 });
topicNoteSchema.plugin(toJSONPlugin);

export const TopicNote = mongoose.models.TopicNote || mongoose.model('TopicNote', topicNoteSchema);
