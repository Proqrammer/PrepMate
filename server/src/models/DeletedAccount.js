import mongoose from 'mongoose';

/**
 * The number of an account that was deleted, nothing else about it. When an older backup is restored,
 * the accounts listed here are deleted again (services/backup.service.js).
 */
const deletedAccountSchema = new mongoose.Schema(
  {
    _id: { type: mongoose.Schema.Types.ObjectId, required: true },
    deletedAt: { type: Date, required: true },
  },
  { versionKey: false },
);

export const DeletedAccount = mongoose.models.DeletedAccount || mongoose.model('DeletedAccount', deletedAccountSchema);
