import mongoose from 'mongoose';
import { toJSONPlugin } from './plugins/toJSON.js';

/**
 * R3-B: development "outbox". When no SMTP server is configured, every email the app would send is
 * stored here (and logged to the server console) so the app is fully usable on localhost without an
 * email account. Admins see it under Admin → Outbox. Entries expire after 7 days (TTL index).
 */
export const MAIL_KINDS = Object.freeze(['verify_email', 'password_reset', 'password_changed', 'email_change_notice']);
export const OUTBOX_TTL_SECONDS = 7 * 24 * 60 * 60;

const mailOutboxSchema = new mongoose.Schema(
  {
    // The account the email belongs to (deleted with the account).
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    to: { type: String, required: true, maxlength: 254 },
    subject: { type: String, required: true, maxlength: 300 },
    kind: { type: String, enum: MAIL_KINDS, required: true },
    // The action link of the email (verification / reset), if any.
    link: { type: String, default: null, maxlength: 2000 },
    text: { type: String, default: '', maxlength: 20_000 },
    createdAt: { type: Date, default: Date.now },
  },
  { timestamps: false },
);

mailOutboxSchema.index({ createdAt: 1 }, { expireAfterSeconds: OUTBOX_TTL_SECONDS });
mailOutboxSchema.plugin(toJSONPlugin);

export const MailOutbox = mongoose.models.MailOutbox || mongoose.model('MailOutbox', mailOutboxSchema);
