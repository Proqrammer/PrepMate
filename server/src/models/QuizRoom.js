import mongoose from 'mongoose';
import { toJSONPlugin } from './plugins/toJSON.js';

export const QUIZ_ROOM_STATUSES = Object.freeze(['lobby', 'question', 'reveal', 'finished']);

const roomQuestionSchema = new mongoose.Schema(
  {
    topicTitle: { type: String, default: '' },
    prompt: { type: String, required: true },
    options: { type: [String], default: [] },
    correctOptionIndex: { type: Number, required: true },
    explanation: { type: String, default: '' },
  },
  { _id: false },
);

const participantSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    name: { type: String, default: '', maxlength: 80 },
    joinedAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

/**
 * A live group quiz over the multiple-choice questions of a shared set (W3 #13). The server owns the
 * clock (questionStartedAt / questionEndsAt); clients poll GET /rooms/:id?since=<version>. Every state
 * change increments `version`. Answers live in QuizAnswer (one insert per answer, no write contention).
 */
const quizRoomSchema = new mongoose.Schema(
  {
    group: { type: mongoose.Schema.Types.ObjectId, ref: 'StudyGroup', required: true },
    set: { type: mongoose.Schema.Types.ObjectId, ref: 'SharedSet', default: null },
    setTitle: { type: String, default: '', maxlength: 120 },
    host: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    hostName: { type: String, default: '', maxlength: 80 },
    status: { type: String, enum: QUIZ_ROOM_STATUSES, default: 'lobby' },
    questions: { type: [roomQuestionSchema], default: [] },
    timePerQuestionSec: { type: Number, min: 5, max: 120, default: 20 },
    currentIndex: { type: Number, default: -1 },
    questionStartedAt: { type: Date, default: null },
    questionEndsAt: { type: Date, default: null },
    revealedAt: { type: Date, default: null },
    participants: { type: [participantSchema], default: [] },
    version: { type: Number, default: 1 },
    startedAt: { type: Date, default: null },
    finishedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

quizRoomSchema.index({ group: 1, createdAt: -1 });
quizRoomSchema.plugin(toJSONPlugin);

export const QuizRoom = mongoose.models.QuizRoom || mongoose.model('QuizRoom', quizRoomSchema);
