import path from 'node:path';
import { ApiError } from '../../utils/ApiError.js';
import { logger } from '../../utils/logger.js';
import { env } from '../../config/env.js';
import { MIN_PAGE_CHARS } from './ocr.js';
import { runOcrInWorker, runParserInWorker } from './runner.js';

export const SUPPORTED_TYPES = Object.freeze({
  '.pdf': 'pdf',
  '.docx': 'docx',
  '.pptx': 'pptx',
  '.txt': 'text',
  '.md': 'text',
  // Lecture recordings: read in the background (services/lecture).
  '.mp3': 'audio',
  '.m4a': 'audio',
  '.wav': 'audio',
  '.ogg': 'audio',
  '.opus': 'audio',
  '.aac': 'audio',
  '.flac': 'audio',
});

const READ_FAILED_MESSAGES = {
  pdf: 'Could not read this PDF (it may be damaged or password-protected)',
  docx: 'Could not read this Word document (it may be damaged or not a real .docx file)',
  pptx: 'Could not read this PowerPoint file (it may be damaged or not a real .pptx file)',
  text: 'Could not read this text file',
  audio: 'Could not read this recording',
};

/** True when a PDF's text layer is too thin to be the real content (a scan, or a scan with page numbers). */
export const looksScanned = (text, pageCount) =>
  String(text ?? '').replace(/\s+/g, '').length < MIN_PAGE_CHARS * Math.max(1, pageCount || 1);

/** Returns the parser kind for a file name, or null if the extension is not supported. */
export const kindForFile = (originalName) => SUPPORTED_TYPES[path.extname(originalName || '').toLowerCase()] ?? null;

/**
 * Extracts normalised plain text from an uploaded file. Parsing runs in a worker thread with a
 * heap limit and a hard timeout (see runner.js), so a hostile file cannot block or crash the API.
 *
 * With `{ allowOcr: true }` (and OCR_ENABLED), a PDF whose text layer is (almost) empty — fewer
 * than MIN_PAGE_CHARS non-space characters per page on average, typical for scans — is not
 * rejected: the result has `needsOcr: true` and the caller runs recognizeScannedPdf() later.
 * @returns {Promise<{ text: string, pageCount: number|null, kind: 'pdf'|'docx'|'pptx'|'text', needsOcr?: true }>}
 * @throws ApiError 415 UNSUPPORTED_FILE_TYPE, 422 EMPTY_TEXT, 422 PARSE_FAILED, 422 FILE_TOO_COMPLEX
 */
export async function extractText(filePath, originalName, { allowOcr = false } = {}) {
  const kind = kindForFile(originalName);
  if (!kind) {
    const allowed = Object.keys(SUPPORTED_TYPES).join(', ');
    throw new ApiError(415, `"${originalName}" is not supported. Allowed types: ${allowed}`, 'UNSUPPORTED_FILE_TYPE');
  }

  let parsed;
  try {
    parsed = await runParserInWorker(kind, filePath);
  } catch (err) {
    if (err instanceof ApiError) throw err; // e.g. 422 FILE_TOO_COMPLEX
    logger.debug(`Text extraction failed for a ${kind} file`, { reason: err?.message });
    throw new ApiError(422, READ_FAILED_MESSAGES[kind], 'PARSE_FAILED');
  }

  const text = parsed?.text ?? '';
  if (kind === 'pdf' && allowOcr && env.OCR_ENABLED && looksScanned(text, parsed?.pageCount)) {
    return { text, pageCount: parsed?.pageCount ?? null, kind, needsOcr: true };
  }
  if (!text) {
    const hint = kind === 'pdf' ? ' (is it a scanned PDF?)' : kind === 'text' ? ' (the file is empty)' : '';
    throw new ApiError(422, `No readable text found${hint}`, 'EMPTY_TEXT');
  }
  return { text, pageCount: parsed.pageCount ?? null, kind };
}

/**
 * Free offline OCR of a scanned PDF (tesseract.js in a worker thread, see parsers/ocr.js).
 * @param {string} filePath
 * @param {{ onProgress?: (p: { done, total, page }) => void, timeoutMs?, maxMemoryMb?, maxPages?, dpi? }} options
 * @returns {Promise<{ text, pageCount, ocrPages, skippedPages, confidence, languages }>}
 * @throws ApiError 422 EMPTY_TEXT (nothing recognised), 422 FILE_TOO_COMPLEX (time / memory),
 *   422 PARSE_FAILED (damaged file)
 */
export async function recognizeScannedPdf(filePath, options = {}) {
  let result;
  try {
    result = await runOcrInWorker(filePath, options);
  } catch (err) {
    if (err instanceof ApiError) throw err;
    logger.debug('OCR failed', { reason: err?.message });
    throw new ApiError(422, READ_FAILED_MESSAGES.pdf, 'PARSE_FAILED');
  }
  if (!result?.text || result.text.replace(/\s+/g, '').length < 10) {
    throw new ApiError(
      422,
      'No readable text found, even with text recognition (OCR). The scan may be too blurry, handwritten or empty.',
      'EMPTY_TEXT',
    );
  }
  return result;
}
