import mongoose from 'mongoose';
import { toJSONPlugin } from './plugins/toJSON.js';
import { preferencesSchema } from './preferences.schema.js';
import { LEGAL_VERSION } from '../config/legal.js';

const refreshTokenSchema = new mongoose.Schema(
  {
    tokenHash: { type: String, required: true },
    expiresAt: { type: Date, required: true },
    createdAt: { type: Date, default: Date.now },
    userAgent: { type: String, maxlength: 300 },
    // Set when the token was exchanged for a new one. Rotated tokens are kept (hash only) so a
    // concurrent refresh within the grace window still works and a later reuse is detected.
    rotatedAt: { type: Date, default: undefined },
  },
  { _id: false },
);

// R3-B: single-use email link (verification or password reset); only the sha256 of the token is stored.
const oneTimeTokenSchema = new mongoose.Schema(
  {
    tokenHash: { type: String, required: true },
    expiresAt: { type: Date, required: true },
    createdAt: { type: Date, default: Date.now },
    email: { type: String, lowercase: true, trim: true, maxlength: 254 },
  },
  { _id: false },
);

const usageSchema = new mongoose.Schema(
  {
    // UTC day the counters belong to, format YYYY-MM-DD. Counters reset when the day changes.
    day: { type: String, default: '' },
    generations: { type: Number, default: 0, min: 0 },
    gradings: { type: Number, default: 0, min: 0 },
  },
  { _id: false },
);

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 80 },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: 254,
      match: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
    },
    passwordHash: { type: String, required: true, select: false, private: true },
    preferredLanguage: { type: String, default: 'en', maxlength: 5 },
    refreshTokens: { type: [refreshTokenSchema], default: [], select: false, private: true },
    usage: { type: usageSchema, default: () => ({}), private: true },
    // W2-B (#10–#12): theme, daily goal, reminder, Pomodoro. Read via GET /preferences (defaults merged).
    preferences: { type: preferencesSchema, default: undefined, private: true },
    // W3 (#14 admin panel). role is derived from ADMIN_EMAILS (login, refresh, startup); never self-assigned.
    role: { type: String, enum: ['user', 'admin'], default: 'user' },
    // A disabled account cannot log in or refresh; its refresh tokens are revoked when it is disabled.
    disabled: { type: Boolean, default: false },
    disabledAt: { type: Date, default: null },
    // Updated at most once per hour (login, register, refresh); drives "active users" in the admin panel.
    lastActiveAt: { type: Date, default: null },
    // R3-B (email verification). Default true: accounts created before verification existed count as
    // verified (startup migration writes it); registration sets false until the link is opened.
    emailVerified: { type: Boolean, default: true },
    emailVerifiedAt: { type: Date, default: null },
    // Pending verification link (sha256 of the token only). `email` is the address being verified:
    // the account's own address, or the new one of a requested email change (applied when verified).
    emailVerification: { type: oneTimeTokenSchema, default: undefined, select: false, private: true },
    // New address of a requested email change, until it is verified (or cancelled).
    pendingEmail: { type: String, default: null, lowercase: true, trim: true, maxlength: 254 },
    // Password reset link (sha256 of the token only, single use, 30 minutes).
    passwordReset: { type: oneTimeTokenSchema, default: undefined, select: false, private: true },
    // R3-B (terms of use / privacy policy): version accepted and when. null = accepted nothing yet
    // (accounts from before the legal pages existed see a one-time notice).
    termsAcceptedAt: { type: Date, default: null },
    termsVersion: { type: String, default: null, maxlength: 20 },
    // When the student confirmed the minimum age or a parent's permission. null = account from before this question.
    ageConfirmedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

// Refresh/logout look users up by token hash (active and recently rotated tokens share the array).
userSchema.index({ 'refreshTokens.tokenHash': 1 });
// R3-B: verification and password reset links look the user up by the token hash.
userSchema.index({ 'emailVerification.tokenHash': 1 });
userSchema.index({ 'passwordReset.tokenHash': 1 });
userSchema.plugin(toJSONPlugin);

/** Shape returned to clients (see CONTRACT.md). */
userSchema.methods.toPublic = function toPublic() {
  return {
    id: String(this._id),
    name: this.name,
    email: this.email,
    preferredLanguage: this.preferredLanguage,
    createdAt: this.createdAt,
    role: this.role || 'user',
    // R3-B
    emailVerified: this.emailVerified !== false,
    pendingEmail: this.pendingEmail || null,
    termsAcceptedAt: this.termsAcceptedAt || null,
    termsVersion: this.termsVersion || null,
    termsUpToDate: this.termsVersion === LEGAL_VERSION,
  };
};

export const User = mongoose.models.User || mongoose.model('User', userSchema);
