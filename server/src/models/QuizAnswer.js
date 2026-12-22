import mongoose from 'mongoose';
import { toJSONPlugin } from './plugins/toJSON.js';

/** One answer in a quiz room (W3 #13). Unique per room, user and question. */
const quizAnswerSchema = new mongoose.Schema(
  {
    room: { type: mongoose.Schema.Types.ObjectId, ref: 'QuizRoom', required: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    index: { type: Number, required: true, min: 0 },
    optionIndex: { type: Number, required: true, min: 0 },
    correct: { type: Boolean, required: true },
    points: { type: Number, required: true, min: 0 },
    elapsedMs: { type: Number, default: 0, min: 0 },
    answeredAt: { type: Date, default: Date.now },
  },
  { timestamps: false },
);

quizAnswerSchema.index({ room: 1, user: 1, index: 1 }, { unique: true });
quizAnswerSchema.index({ user: 1 });
quizAnswerSchema.plugin(toJSONPlugin);

export const QuizAnswer = mongoose.models.QuizAnswer || mongoose.model('QuizAnswer', quizAnswerSchema);
