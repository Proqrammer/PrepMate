import mongoose from 'mongoose';
import { toJSONPlugin } from './plugins/toJSON.js';

/**
 * Public link to the exam questions of one subject: whoever has the token can read the questions and
 * slide numbers. At most one link per subject. The token itself is stored (not a hash, unlike calendar
 * feeds), because the owner can come back and copy the same link again; deleting the document ends it.
 */
const sharedListSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    subject: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', required: true, unique: true },
    token: { type: String, required: true, unique: true, private: true },
  },
  { timestamps: true },
);

sharedListSchema.plugin(toJSONPlugin);

export const SharedList = mongoose.models.SharedList || mongoose.model('SharedList', sharedListSchema);
