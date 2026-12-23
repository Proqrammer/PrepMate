import mongoose from 'mongoose';
import { toJSONPlugin } from './plugins/toJSON.js';

const questionSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    subject: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', required: true },
    topic: { type: mongoose.Schema.Types.ObjectId, ref: 'Topic', default: null },
    type: { type: String, enum: ['mcq', 'open'], required: true },
    prompt: { type: String, required: true, trim: true, maxlength: 4000 },
    // MCQ only: 3-6 options and the index of the correct one.
    options: { type: [String], default: [] },
    correctOptionIndex: { type: Number, min: 0, default: null },
    // Model answer in academic English (what a top student would write in the exam).
    modelAnswer: { type: String, default: '', maxlength: 8000 },
    // Why the answer is correct, in the subject's explanation language.
    explanation: { type: String, default: '', maxlength: 8000 },
    difficulty: { type: String, enum: ['easy', 'medium', 'hard'], default: 'medium' },
    // How likely it is to appear in the exam, judged from emphasis in the materials.
    likelihood: { type: String, enum: ['high', 'medium', 'low'], default: 'medium' },
    // W3 (#13): set when the question was copied from a group's shared question set. Such questions
    // survive regeneration (they are re-linked to a topic by topicTitle) and are never regenerated.
    origin: {
      type: new mongoose.Schema(
        {
          kind: { type: String, enum: ['shared_set'], required: true },
          set: { type: mongoose.Schema.Types.ObjectId, default: null },
          setTitle: { type: String, maxlength: 120, default: '' },
          sharedByName: { type: String, maxlength: 80, default: '' },
          topicTitle: { type: String, maxlength: 300, default: '' },
        },
        { _id: false },
      ),
      default: undefined,
    },
  },
  { timestamps: true },
);

questionSchema.index({ subject: 1, topic: 1 });
questionSchema.index({ owner: 1, subject: 1, topic: 1 });
questionSchema.plugin(toJSONPlugin);

export const Question = mongoose.models.Question || mongoose.model('Question', questionSchema);
