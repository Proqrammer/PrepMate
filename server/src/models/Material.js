import mongoose from 'mongoose';
import { toJSONPlugin } from './plugins/toJSON.js';

const materialSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    subject: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', required: true },
    originalName: { type: String, required: true, trim: true, maxlength: 255 },
    mimeType: { type: String, maxlength: 150, default: '' },
    size: { type: Number, min: 0, default: 0 },
    kind: { type: String, enum: ['pdf', 'docx', 'pptx', 'text', 'audio'], required: true },
    // Extracted plain text. Never sent to the client (select:false + private).
    text: { type: String, default: '', select: false, private: true },
    charCount: { type: Number, min: 0, default: 0 },
    pageCount: { type: Number, min: 0, default: null },
    // 'processing': a scanned PDF or a lecture recording that is being read in the background.
    status: { type: String, enum: ['ready', 'failed', 'processing'], required: true },
    error: { type: String, maxlength: 500, default: null },
    // 'exam_questions': an official list of exam questions (feature "Exam questions"). Such
    // materials are parsed into ExamQuestion documents and never become study topics.
    role: { type: String, enum: ['material', 'exam_questions'], default: 'material' },
    // Slides / pages with a picture on this computer (pageImages.service.js) and those with a figure.
    pages: {
      type: new mongoose.Schema({ images: { type: [Number], default: [] }, figures: { type: [Number], default: [] } }, { _id: false }),
      default: undefined,
    },
    // true when (part of) the text was recognised with OCR from a scanned PDF: may contain errors.
    ocr: { type: Boolean, default: false },
    // Progress (pages of a scan, minutes of a recording) and result details.
    ocrInfo: {
      type: new mongoose.Schema(
        {
          done: { type: Number, min: 0, default: 0 },
          total: { type: Number, min: 0, default: 0 },
          ocrPages: { type: Number, min: 0, default: 0 },
          skippedPages: { type: Number, min: 0, default: 0 },
          confidence: { type: Number, min: 0, max: 100, default: null },
          languages: { type: [String], default: [] },
        },
        { _id: false },
      ),
      default: undefined,
    },
  },
  { timestamps: true },
);

materialSchema.index({ subject: 1, createdAt: 1 });
materialSchema.index({ owner: 1, subject: 1, role: 1 });
materialSchema.plugin(toJSONPlugin);

export const Material = mongoose.models.Material || mongoose.model('Material', materialSchema);
