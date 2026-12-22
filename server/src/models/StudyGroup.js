import mongoose from 'mongoose';
import { toJSONPlugin } from './plugins/toJSON.js';

export const GROUP_MEMBER_LIMIT = 50;
export const GROUP_ROLES = Object.freeze(['owner', 'member']);

const memberSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    role: { type: String, enum: GROUP_ROLES, default: 'member' },
    joinedAt: { type: Date, default: Date.now },
    // Group leaderboard: only members who opted in are listed (default off).
    leaderboardOptIn: { type: Boolean, default: false },
  },
  { _id: false },
);

/**
 * A study group (W3 #13). Members are embedded (≤ GROUP_MEMBER_LIMIT). Only question-set snapshots
 * (SharedSet) and quiz rooms live in a group — never materials, extracted text, notes or highlights.
 */
const studyGroupSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 80 },
    description: { type: String, trim: true, maxlength: 500, default: '' },
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    members: { type: [memberSchema], default: [] },
    memberLimit: { type: Number, min: 2, max: GROUP_MEMBER_LIMIT, default: GROUP_MEMBER_LIMIT },
    // Invite link: random code, revocable (null), optional expiry. Visible to the owner only.
    invite: {
      type: new mongoose.Schema(
        {
          code: { type: String, required: true, maxlength: 32 },
          createdAt: { type: Date, default: Date.now },
          expiresAt: { type: Date, default: null },
        },
        { _id: false },
      ),
      default: null,
    },
    // Revision for optimistic concurrency of member changes (join, leave, remove, transfer, opt-in).
    rev: { type: Number, default: 0 },
  },
  { timestamps: true },
);

studyGroupSchema.index({ 'members.user': 1 });
studyGroupSchema.index({ 'invite.code': 1 });
studyGroupSchema.plugin(toJSONPlugin);

export const StudyGroup = mongoose.models.StudyGroup || mongoose.model('StudyGroup', studyGroupSchema);
