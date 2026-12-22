import mongoose from 'mongoose';
import { toJSONPlugin } from './plugins/toJSON.js';

/**
 * R3-C: what the optional local AI (Ollama, hybrid mode) wrote for one topic in one language:
 * a translation of the student's visible notes and a short "simple explanation". The topic itself
 * is never changed, so the original notes (and the student's edits) stay as they are.
 * `hashes` fingerprint the topic fields each part was made from; a different hash today means the
 * student edited the topic (or it was regenerated) since, and that part is out of date.
 */
const translatedTermSchema = new mongoose.Schema(
  {
    term: { type: String, required: true, maxlength: 200 },
    translatedTerm: { type: String, default: '', maxlength: 300 },
    definition: { type: String, default: '', maxlength: 4000 },
  },
  { _id: false },
);

const simpleSentenceSchema = new mongoose.Schema(
  {
    text: { type: String, required: true, maxlength: 1200 },
    // false: the sentence cites no sentence of the materials (shown as "not in your materials").
    grounded: { type: Boolean, default: true },
  },
  { _id: false },
);

const topicTranslationSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    subject: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', required: true },
    topic: { type: mongoose.Schema.Types.ObjectId, ref: 'Topic', required: true },
    language: { type: String, required: true, maxlength: 5 },
    sourceLanguage: { type: String, default: null, maxlength: 5 },
    // Translated text of the visible (student's) version.
    title: { type: String, default: '', maxlength: 600 },
    summary: { type: String, default: '', maxlength: 6000 },
    explanation: { type: String, default: '', maxlength: 120_000 },
    keyPoints: { type: [String], default: [] },
    keyTerms: { type: [translatedTermSchema], default: [] },
    simple: { type: [simpleSentenceSchema], default: [] },
    hashes: {
      text: { type: String, default: null },
      terms: { type: String, default: null },
      simple: { type: String, default: null },
    },
    model: { type: String, default: '', maxlength: 200 },
    textAt: { type: Date, default: null },
    termsAt: { type: Date, default: null },
    simpleAt: { type: Date, default: null },
  },
  { timestamps: true },
);

topicTranslationSchema.index({ topic: 1, language: 1 }, { unique: true });
topicTranslationSchema.index({ subject: 1, language: 1 });
topicTranslationSchema.plugin(toJSONPlugin);

export const TopicTranslation = mongoose.models.TopicTranslation || mongoose.model('TopicTranslation', topicTranslationSchema);
