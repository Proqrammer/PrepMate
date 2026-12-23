import mongoose from 'mongoose';

/** The picture a student uploaded for a subject: a small WebP (services/subjectCover.service.js). In the database, so that backups have it. */
const subjectCoverSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    subject: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', required: true, unique: true },
    image: { type: Buffer, required: true },
  },
  { timestamps: true },
);

export const SubjectCover = mongoose.models.SubjectCover || mongoose.model('SubjectCover', subjectCoverSchema);
