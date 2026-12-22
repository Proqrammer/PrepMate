import mongoose from 'mongoose';
import { toJSONPlugin } from './plugins/toJSON.js';

export const ADMIN_ACTIONS = Object.freeze(['user.disable', 'user.enable']);

/**
 * Who did what to whom in the admin panel (W3 #14). Emails are snapshots so the log stays readable
 * after an account is deleted; deleting the target's account replaces its email with "deleted user".
 */
const adminAuditLogSchema = new mongoose.Schema(
  {
    actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    actorEmail: { type: String, maxlength: 254, default: '' },
    action: { type: String, enum: ADMIN_ACTIONS, required: true },
    target: {
      kind: { type: String, enum: ['user'], default: 'user' },
      id: { type: mongoose.Schema.Types.ObjectId, default: null },
      email: { type: String, maxlength: 254, default: '' },
    },
    details: { type: String, maxlength: 500, default: '' },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

adminAuditLogSchema.index({ createdAt: -1 });
adminAuditLogSchema.plugin(toJSONPlugin);

export const AdminAuditLog = mongoose.models.AdminAuditLog || mongoose.model('AdminAuditLog', adminAuditLogSchema);
