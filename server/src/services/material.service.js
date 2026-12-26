import fs from 'node:fs/promises';
import path from 'node:path';
import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { Material, Subject } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { logger } from '../utils/logger.js';
import { isExpired } from '../jobs/lease.js';
import { looksLikeQuestionList } from './examQuestions/parse.js';
import { extractText, kindForFile } from './parsers/index.js';
import { cancelOcr, enqueueOcr, failLostReading, keepFileForOcr, reserveOcrPlace } from './ocr.service.js';
import { keepFileForPages, makePageImages, removePageImages } from './pageImages.service.js';
import { assertSubjectOwned } from './subject.service.js';

export async function listMaterials(userId, subjectId) {
  await assertSubjectOwned(userId, subjectId);
  const scope = { owner: userId, subject: subjectId };
  const materials = await Material.find(scope).sort({ createdAt: 1 });
  const lost = materials.some((material) => material.status === 'processing' && isExpired(material)) && (await failLostReading(scope));
  return lost ? Material.find(scope).sort({ createdAt: 1 }) : materials;
}

const failureMessage = (err) => {
  if (err instanceof ApiError && err.statusCode < 500) return err.message.slice(0, 500);
  logger.error('Unexpected error while reading an uploaded file', err);
  return 'Could not read this file';
};

const subjectGone = () => ApiError.notFound('Subject not found');

/** Rejects an upload that would take the subject over env.MAX_MATERIALS_PER_SUBJECT. */
export const assertMaterialCapacity = async (userId, subjectId, incoming) => {
  const limit = env.MAX_MATERIALS_PER_SUBJECT;
  const existing = await Material.countDocuments({ owner: userId, subject: subjectId });
  if (existing + incoming > limit) {
    const left = Math.max(0, limit - existing);
    throw ApiError.conflict(
      `A subject can hold up to ${limit} materials. It has ${existing}, so you can add ${left} more` +
        `${left ? '' : ' (delete some materials first)'}.`,
      'MATERIAL_LIMIT_REACHED',
    );
  }
};

/**
 * Extracts text from each uploaded temp file and stores a Material per file.
 * One unreadable file never fails the batch: it is stored with status 'failed' and an error.
 * The caller is responsible for deleting the temp files.
 * @throws ApiError 409 MATERIAL_LIMIT_REACHED, 404 if the subject is deleted meanwhile
 */
export async function createMaterialsFromUploads(userId, subjectId, files, { role = 'material' } = {}) {
  await assertMaterialCapacity(userId, subjectId, files.length);
  const materials = [];
  const subjectStillExists = () => Subject.exists({ _id: subjectId, owner: userId });
  // Extraction can take a while: if the subject (or the account) was deleted meanwhile, drop
  // what this request stored instead of leaving orphaned materials behind.
  const abort = async () => {
    if (materials.length) await Material.deleteMany({ _id: mongoose.trusted({ $in: materials.map((m) => m._id) }) });
    throw subjectGone();
  };

  const ocrQueue = [];
  const pageQueue = []; // pictures of slides and pages: made in the background
  const dropOcr = () =>
    Promise.all(
      ocrQueue.splice(0).map((item) => {
        item.release();
        return fs.rm(item.ocrPath, { force: true });
      }),
    );
  const storeFiles = async () => {
    for (const file of files) {
      const base = {
        owner: userId,
        subject: subjectId,
        originalName: (file.originalname || 'file').slice(0, 255),
        mimeType: (file.mimetype || '').slice(0, 150),
        size: file.size ?? 0,
        kind: kindForFile(file.originalname) ?? 'text',
        role,
      };
      let doc;
      try {
        const isRecording = base.kind === 'audio' && role === 'material';
        const { text, pageCount, kind, needsOcr } = isRecording
          ? { text: '', pageCount: null, kind: 'audio', needsOcr: true }
          : await extractText(file.path, file.originalname, { allowOcr: true });
        let ocrPath = null;
        if (needsOcr) {
          // Scanned PDF or recording: read in the background (status 'processing' until that finishes).
          const release = reserveOcrPlace(userId); // 429 → this file is stored as failed, with the reason
          ocrPath = await keepFileForOcr(file.path, path.extname(file.originalname).toLowerCase()).catch((err) => {
            release();
            throw err;
          });
          doc = { ...base, kind, text: '', charCount: 0, pageCount, status: 'processing', error: null, ocrInfo: { done: 0, total: 0 } };
          ocrQueue.push({ doc, ocrPath, release });
        } else {
          doc = { ...base, kind, text, charCount: text.length, pageCount, status: 'ready', error: null };
          // A lecture among the lecturer's lists: notes are made from it, like from any other lecture.
          if (role === 'exam_questions' && !looksLikeQuestionList(text)) doc.role = 'material';
        }
      } catch (err) {
        doc = { ...base, status: 'failed', error: failureMessage(err) };
      }
      if (!(await subjectStillExists())) await abort();
      const created = await Material.create(doc);
      if (doc.status !== 'failed' && doc.role === 'material') {
        const pendingOcr = ocrQueue.find((item) => item.doc === doc);
        const copy = await keepFileForPages(pendingOcr?.ocrPath || file.path, doc.kind).catch(() => null);
        if (copy) pageQueue.push({ materialId: created._id, filePath: copy, kind: doc.kind });
      }
      const pending = ocrQueue.find((item) => item.doc === doc);
      if (pending) pending.material = created;
      materials.push(created);
    }
    if (materials.length && !(await subjectStillExists())) await abort();
  };

  try {
    await storeFiles();
  } catch (err) {
    await dropOcr();
    await Promise.all(pageQueue.map((item) => fs.rm(item.filePath, { force: true })));
    throw err;
  }
  for (const item of ocrQueue) {
    enqueueOcr({ materialId: item.material._id, ownerId: userId, subjectId, filePath: item.ocrPath, kind: item.doc.kind, release: item.release });
  }
  for (const item of pageQueue) makePageImages(item);
  return materials;
}

export async function deleteMaterial(userId, materialId) {
  const { deletedCount } = await Material.deleteOne({ _id: materialId, owner: userId });
  if (!deletedCount) throw ApiError.notFound('Material not found');
  cancelOcr({ materialId });
  await removePageImages([materialId]);
}
