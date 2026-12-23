import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import multer from 'multer';
import { env } from '../config/env.js';
import { SUPPORTED_TYPES, kindForFile } from '../services/parsers/index.js';
import { ApiError } from '../utils/ApiError.js';
import { logger } from '../utils/logger.js';

export const ANSWER_FILE_MB = 25;

let uploadDirReady = null;

/** Creates the temporary upload directory (idempotent, cached). */
export const ensureUploadDir = () => {
  uploadDirReady ??= fs.mkdir(env.UPLOAD_DIR, { recursive: true }).catch((err) => {
    uploadDirReady = null;
    throw err;
  });
  return uploadDirReady;
};

/**
 * Removes temp files left behind by a crashed process. Uploaded files are only meant to live
 * for the duration of one request, so anything older than maxAgeMs is stale.
 */
export const cleanupStaleUploads = async (maxAgeMs = 60 * 60 * 1000) => {
  await ensureUploadDir();
  const entries = await fs.readdir(env.UPLOAD_DIR, { withFileTypes: true });
  const cutoff = Date.now() - maxAgeMs;
  let removed = 0;
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    const filePath = path.join(env.UPLOAD_DIR, entry.name);
    try {
      const stats = await fs.stat(filePath);
      if (stats.mtimeMs < cutoff) {
        await fs.rm(filePath, { force: true });
        removed += 1;
      }
    } catch (err) {
      logger.warn(`Could not clean up stale upload ${entry.name}`, err);
    }
  }
  if (removed) logger.info(`Removed ${removed} stale upload(s)`);
  return removed;
};

/** Deletes temp files of a request; never throws. */
export const removeUploadedFiles = async (files = []) => {
  await Promise.all(
    files.map((file) =>
      fs.rm(file.path, { force: true }).catch((err) => logger.warn(`Could not delete temp file ${file.filename}`, err)),
    ),
  );
};

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    ensureUploadDir().then(() => cb(null, env.UPLOAD_DIR), cb);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase().replace(/[^.a-z0-9]/g, '').slice(0, 8);
    cb(null, `${crypto.randomBytes(16).toString('hex')}${ext}`);
  },
});

const fileFilter = (_req, file, cb) => {
  const ext = path.extname(file.originalname || '').toLowerCase();
  if (!SUPPORTED_TYPES[ext]) {
    const allowed = Object.keys(SUPPORTED_TYPES).join(', ');
    return cb(new ApiError(415, `"${file.originalname}" is not supported. Allowed types: ${allowed}`, 'UNSUPPORTED_FILE_TYPE'));
  }
  return cb(null, true);
};

const multerInstance = multer({
  storage,
  fileFilter,
  defParamCharset: 'utf8',
  limits: {
    fileSize: Math.max(env.MAX_FILE_SIZE_MB, env.MAX_AUDIO_SIZE_MB) * 1024 * 1024,
    files: env.MAX_FILES_PER_UPLOAD,
    fields: 10,
    fieldSize: 64 * 1024,
    parts: env.MAX_FILES_PER_UPLOAD + 10,
  },
});

/** Only recordings may be larger than MAX_FILE_SIZE_MB. */
const limitDocumentSize = async (req, _res, next) => {
  const files = req.files ?? [];
  if (!files.some((file) => kindForFile(file.originalname) !== 'audio' && file.size > env.MAX_FILE_SIZE_MB * 1024 * 1024)) return next();
  await removeUploadedFiles(files);
  return next(new ApiError(413, `File is too large (max ${env.MAX_FILE_SIZE_MB} MB per file)`, 'FILE_TOO_LARGE'));
};

/** Accepts 1..MAX_FILES_PER_UPLOAD files in the multipart field `files`. */
export const uploadMaterials = [multerInstance.array('files', env.MAX_FILES_PER_UPLOAD), limitDocumentSize];

/** One spoken or photographed answer in the field `file`. The controller deletes it. */
const ANSWER_EXTENSIONS = new Set([
  '', '.webm', '.ogg', '.oga', '.ogv', '.mp4', '.m4a', '.wav', '.mp3', '.aac', '.flac', '.jpg', '.jpeg', '.png', '.webp',
]);
const answerFileFilter = (_req, file, cb) => {
  const ext = path.extname(file.originalname || '').toLowerCase();
  if (!ANSWER_EXTENSIONS.has(ext)) {
    return cb(new ApiError(415, `"${file.originalname}" is not supported for answers.`, 'UNSUPPORTED_FILE_TYPE'));
  }
  return cb(null, true);
};
const answerFile = multer({
  storage,
  fileFilter: answerFileFilter,
  limits: { fileSize: ANSWER_FILE_MB * 1024 * 1024, files: 1, fields: 2, fieldSize: 1024, parts: 4 },
}).single('file');
const uploadMessage = (err, maxMb) => {
  if (err?.code === 'LIMIT_FILE_SIZE') return new ApiError(413, `File is too large (max ${maxMb} MB per file)`, 'FILE_TOO_LARGE');
  if (['LIMIT_FILE_COUNT', 'LIMIT_PART_COUNT', 'LIMIT_UNEXPECTED_FILE', 'LIMIT_FIELD_COUNT', 'LIMIT_FIELD_KEY', 'LIMIT_FIELD_VALUE'].includes(err?.code)) {
    return ApiError.badRequest('Upload one recording or picture in the "file" field');
  }
  return err;
};
/** The picture of a subject in the field `file`: already made small by the page, so it stays in memory. */
const COVER_FILE_MB = 2;
const coverFile = multer({ storage: multer.memoryStorage(), limits: { fileSize: COVER_FILE_MB * 1024 * 1024, files: 1, fields: 0, parts: 2 } }).single('file');
export const uploadCoverFile = (req, res, next) => coverFile(req, res, (err) => next(uploadMessage(err, COVER_FILE_MB)));

export const uploadAnswerFile = (req, res, next) => answerFile(req, res, (err) => next(uploadMessage(err, ANSWER_FILE_MB)));
