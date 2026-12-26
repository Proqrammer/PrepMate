/**
 * Background reading of scanned PDFs (OCR, feature #6) and lecture recordings (services/lecture). An upload whose PDF has no usable text layer is
 * stored as a material with status 'processing'; its temp file is moved to UPLOAD_DIR/ocr and
 * recognised here, one file at a time, in a parser worker (see parsers/ocr.js). The file is
 * deleted as soon as recognition ends (success or failure), like every other upload.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { Material } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { keepAlive, LEASE_MS } from '../jobs/lease.js';
import { logger } from '../utils/logger.js';
import { transcribeRecording } from './lecture/transcribe.js';
import { recognizeScannedPdf } from './parsers/index.js';

const PROGRESS_WRITE_INTERVAL_MS = 800;
export const OCR_INTERRUPTED_MESSAGE =
  'Text recognition (OCR) was interrupted because the server restarted. Please upload the file again.';

export const AUDIO_INTERRUPTED_MESSAGE = 'Reading the recording was interrupted because the server restarted. Please upload the file again.';

export const ocrDir = () => path.join(env.UPLOAD_DIR, 'ocr');

const tasks = new Set();
/** Scheduled OCR per material: { ownerId, subjectId, filePath, controller, release }. */
const scheduled = new Map();

// Files per student that hold an OCR place (reserved during the upload, freed when OCR ends or is
// cancelled). In memory like the queue itself: OCR does not survive a restart.
const places = new Map();

export const tooManyOcrFiles = () =>
  new ApiError(
    429,
    `You already have ${env.OCR_MAX_PENDING_PER_USER} scanned files waiting for text recognition (OCR). Upload this one again when they are done.`,
    'OCR_QUEUE_FULL',
  );

/** Takes one of the student's OCR places; returns the function that frees it (safe to call twice). */
export function reserveOcrPlace(ownerId) {
  const key = String(ownerId);
  const used = places.get(key) ?? 0;
  if (used >= env.OCR_MAX_PENDING_PER_USER) throw tooManyOcrFiles();
  places.set(key, used + 1);
  let held = true;
  return () => {
    if (!held) return;
    held = false;
    const left = (places.get(key) ?? 1) - 1;
    if (left > 0) places.set(key, left);
    else places.delete(key);
  };
}

/** Moves an uploaded temp file into the OCR folder (it must outlive the request). */
export async function keepFileForOcr(filePath, extension = '.pdf') {
  await fs.mkdir(ocrDir(), { recursive: true });
  const target = path.join(ocrDir(), `${crypto.randomBytes(16).toString('hex')}${extension}`);
  try {
    await fs.rename(filePath, target);
  } catch {
    await fs.copyFile(filePath, target);
  }
  return target;
}

const failureMessage = (err) => {
  if (err instanceof ApiError && err.statusCode < 500) return err.message.slice(0, 500);
  logger.error('Unexpected error during OCR', err);
  return 'Could not read this file';
};

/** Runs OCR for one material; never throws. Removes the file in every case. */
async function processMaterial(materialId, ownerId, filePath, signal, kind) {
  let lastWrite = 0;
  // The latest progress write. It is awaited before the final status is written: on FerretDB an update
  // rewrites the whole document, so a late progress write could otherwise put 'processing' back.
  let progressWrite = Promise.resolve();
  const scope = { _id: materialId, owner: ownerId, status: 'processing' };
  const stopSigns = keepAlive(Material, scope); // another server must not call it interrupted
  try {
    if (!(await Material.exists(scope))) return;
    const read = kind === 'audio' ? transcribeRecording : recognizeScannedPdf;
    const result = await read(filePath, {
      signal,
      onProgress: ({ done, total }) => {
        const now = Date.now();
        if (done < total && now - lastWrite < PROGRESS_WRITE_INTERVAL_MS) return;
        lastWrite = now;
        // Not awaited here: a deleted material simply matches nothing.
        progressWrite = progressWrite.then(() =>
          Material.updateOne(scope, { $set: { 'ocrInfo.done': done, 'ocrInfo.total': total } }).catch(() => {}),
        );
      },
    });
    await progressWrite;
    const text = result.text.slice(0, env.MAX_MATERIAL_CHARS);
    await Material.updateOne(scope, {
      $set: {
        status: 'ready',
        error: null,
        text,
        charCount: text.length,
        pageCount: result.pageCount ?? null,
        ocr: result.ocrPages > 0,
        ocrInfo: {
          done: result.ocrPages,
          total: result.ocrPages,
          ocrPages: result.ocrPages,
          skippedPages: result.skippedPages,
          confidence: result.confidence,
          languages: result.languages,
        },
      },
    });
    logger.info('OCR finished', { material: String(materialId), pages: result.ocrPages, confidence: result.confidence });
    await afterOcr(materialId, ownerId);
  } catch (err) {
    if (signal?.aborted) {
      logger.info('OCR cancelled: the file was deleted', { material: String(materialId) });
      return;
    }
    logger.info('OCR failed', { material: String(materialId), code: err?.code });
    await progressWrite;
    await Material.updateOne(scope, { $set: { status: 'failed', error: failureMessage(err) } }).catch((e) =>
      logger.warn('Could not mark an OCR material as failed', { error: e.message }),
    );
  } finally {
    stopSigns();
    await fs.rm(filePath, { force: true }).catch(() => {});
  }
}

/** An exam-question list that needed OCR is parsed into questions once its text exists; a lecture in the wrong place becomes one again. */
async function afterOcr(materialId, ownerId) {
  const material = await Material.findOne({ _id: materialId, owner: ownerId, role: 'exam_questions' }).select('+text').lean();
  if (!material) return;
  try {
    const { sortListFile } = await import('./examQuestion.service.js');
    await sortListFile(String(ownerId), material);
  } catch (err) {
    logger.warn('Could not take the exam questions out of an OCR material', { reason: err?.message });
  }
}

/** Schedules OCR (runs in the background; OCR itself is limited to one file at a time). */
export function enqueueOcr({ materialId, ownerId, subjectId = null, filePath, kind = 'pdf', release = () => {} }) {
  const controller = new AbortController();
  const entry = { ownerId: String(ownerId), subjectId: String(subjectId), filePath, controller, release };
  scheduled.set(String(materialId), entry);
  const task = processMaterial(materialId, ownerId, filePath, controller.signal, kind).finally(() => {
    release();
    scheduled.delete(String(materialId));
    tasks.delete(task);
  });
  tasks.add(task);
  return task;
}

/**
 * Cancels the scheduled OCR of a deleted material, or of everything of a deleted subject / account:
 * stops the worker, deletes the file and frees the place at once.
 * @returns {number} cancelled files
 */
export function cancelOcr({ materialId, subjectId, ownerId }) {
  let cancelled = 0;
  for (const [id, entry] of scheduled) {
    const match =
      (materialId && id === String(materialId)) || (subjectId && entry.subjectId === String(subjectId)) || (ownerId && entry.ownerId === String(ownerId));
    if (!match || entry.controller.signal.aborted) continue;
    entry.controller.abort(new Error('OCR cancelled'));
    entry.release();
    fs.rm(entry.filePath, { force: true }).catch(() => {});
    cancelled += 1;
  }
  return cancelled;
}

export const hasPendingOcr = () => scheduled.size > 0 || tasks.size > 0;

/** Resolves when every scheduled OCR task has finished (tests, graceful shutdown). */
export const waitForOcrIdle = () => Promise.allSettled([...tasks]);

/** Aborts active OCR tasks during shutdown and waits for cleanup without deleting queued DB records prematurely. */
export async function stopOcr() {
  for (const entry of scheduled.values()) {
    if (!entry.controller.signal.aborted) {
      entry.controller.abort(new Error('Server shutting down'));
      entry.release();
    }
  }
  await waitForOcrIdle();
}

/**
 * Reading does not survive a restart: files left 'processing' without a sign of life fail with a clear message.
 * `scope`: also asked for one subject whenever its files are listed, because another server may still be at work at the start.
 */
export async function failLostReading(scope = {}) {
  const lost = { ...scope, status: 'processing', updatedAt: mongoose.trusted({ $lt: new Date(Date.now() - LEASE_MS) }) };
  const audio = await Material.updateMany({ ...lost, kind: 'audio' }, { $set: { status: 'failed', error: AUDIO_INTERRUPTED_MESSAGE } });
  const scans = await Material.updateMany(lost, { $set: { status: 'failed', error: OCR_INTERRUPTED_MESSAGE } });
  return audio.modifiedCount + scans.modifiedCount;
}

/** On startup: what a server left behind, and the files it kept for reading (each server has its own folder of files). */
export async function recoverInterruptedOcr() {
  const modifiedCount = await failLostReading();
  await fs.rm(ocrDir(), { recursive: true, force: true }).catch(() => {});
  if (modifiedCount) logger.info(`Marked ${modifiedCount} interrupted OCR upload(s) as failed`);
  return modifiedCount;
}
