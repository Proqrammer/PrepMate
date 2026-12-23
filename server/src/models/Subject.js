import mongoose from 'mongoose';
import { toJSONPlugin } from './plugins/toJSON.js';

const subjectSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 120 },
    description: { type: String, trim: true, maxlength: 1000, default: '' },
    examDate: { type: Date, default: null },
    // Explanation language code (see LANGUAGES in services/ai). English academic terms are kept.
    language: { type: String, default: 'en', maxlength: 5 },
    // Picture on its card: '' = one that fits the name, a name of client/src/utils/subjectCovers.js, or 'own-…' (SubjectCover).
    cover: { type: String, default: '', maxlength: 24 },
    lastGeneratedAt: { type: Date, default: null },
    archived: { type: Boolean, default: false },
    // R3-C: optional local AI (Ollama, AI_MODE=hybrid) per subject; unset = on.
    localAi: {
      translate: { type: Boolean },
      simple: { type: Boolean },
    },
  },
  { timestamps: true },
);

subjectSchema.index({ owner: 1, createdAt: -1 });
subjectSchema.plugin(toJSONPlugin);

export const Subject = mongoose.models.Subject || mongoose.model('Subject', subjectSchema);
