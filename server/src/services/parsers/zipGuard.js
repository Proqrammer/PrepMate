import { env } from '../../config/env.js';
import { ApiError } from '../../utils/ApiError.js';

const MB = 1024 * 1024;

/** Archives with more entries than this are refused before anything is inflated. */
export const MAX_ZIP_ENTRIES = 10_000;

export const FILE_TOO_COMPLEX_MESSAGE = 'This file could not be processed (too large or too complex).';
export const fileTooComplex = () => new ApiError(422, FILE_TOO_COMPLEX_MESSAGE, 'FILE_TOO_COMPLEX');

export const zipLimits = () => ({
  maxEntryBytes: env.ZIP_MAX_ENTRY_MB * MB,
  maxTotalBytes: env.ZIP_MAX_TOTAL_MB * MB,
});

/** XML parts (including .rels) are what the docx/pptx parsers inflate; media stays untouched. */
export const isXmlPart = (name) => /\.(xml|rels)$/i.test(name);

/**
 * Uncompressed size declared in the zip's central directory. Relies on a JSZip 3.x internal:
 * for loaded archives `file._data` is a CompressedObject with `uncompressedSize`.
 */
const declaredSize = (file) => {
  const size = file?._data?.uncompressedSize;
  return Number.isFinite(size) && size >= 0 ? size : 0;
};

/**
 * Zip-bomb guard run BEFORE inflating anything: rejects archives with too many entries, or whose
 * parts to be parsed declare more than ZIP_MAX_ENTRY_MB each / ZIP_MAX_TOTAL_MB together.
 * Declared sizes can lie, so readZipEntryText also enforces the limits while inflating; the
 * worker's heap limit and timeout are the final guard.
 * @throws ApiError 422 FILE_TOO_COMPLEX
 */
export const assertZipWithinLimits = (zip, shouldCount = isXmlPart) => {
  const entries = Object.values(zip.files).filter((file) => !file.dir);
  if (entries.length > MAX_ZIP_ENTRIES) throw fileTooComplex();
  const { maxEntryBytes, maxTotalBytes } = zipLimits();
  let total = 0;
  for (const file of entries) {
    if (!shouldCount(file.name)) continue;
    const size = declaredSize(file);
    if (size > maxEntryBytes) throw fileTooComplex();
    total += size;
    if (total > maxTotalBytes) throw fileTooComplex();
  }
};

/** Tracks how many inflated bytes one archive may still produce. */
export const createReadBudget = () => {
  const { maxEntryBytes, maxTotalBytes } = zipLimits();
  return { maxEntryBytes, remaining: maxTotalBytes };
};

/**
 * Inflates one entry as UTF-8 text, aborting as soon as it produces more bytes than allowed
 * (per entry and for the whole archive), whatever the central directory claims.
 * @throws ApiError 422 FILE_TOO_COMPLEX
 */
export const readZipEntryText = (file, budget = createReadBudget()) =>
  new Promise((resolve, reject) => {
    const cap = Math.min(budget.maxEntryBytes, budget.remaining);
    const chunks = [];
    let size = 0;
    let settled = false;
    const stream = file.internalStream('uint8array');
    stream
      .on('data', (chunk) => {
        if (settled) return;
        size += chunk.length;
        if (size > cap) {
          settled = true;
          stream.pause();
          reject(fileTooComplex());
          return;
        }
        chunks.push(chunk);
      })
      .on('error', (err) => {
        if (settled) return;
        settled = true;
        reject(err);
      })
      .on('end', () => {
        if (settled) return;
        settled = true;
        budget.remaining -= size;
        resolve(Buffer.concat(chunks.map((c) => Buffer.from(c.buffer, c.byteOffset, c.byteLength))).toString('utf8'));
      });
    stream.resume();
  });

/**
 * Inflates one binary entry while aborting as soon as inflated bytes exceed `maxBytes`,
 * regardless of what compressed/uncompressed sizes the zip central directory declares.
 */
export const readZipEntryBuffer = (file, maxBytes) =>
  new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let settled = false;
    const stream = file.internalStream('uint8array');
    stream
      .on('data', (chunk) => {
        if (settled) return;
        size += chunk.length;
        if (size > maxBytes) {
          settled = true;
          stream.pause();
          reject(fileTooComplex());
          return;
        }
        chunks.push(chunk);
      })
      .on('error', (err) => {
        if (settled) return;
        settled = true;
        reject(err);
      })
      .on('end', () => {
        if (settled) return;
        settled = true;
        resolve(Buffer.concat(chunks.map((c) => Buffer.from(c.buffer, c.byteOffset, c.byteLength))));
      });
    stream.resume();
  });
