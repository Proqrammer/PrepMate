import { normalizeText } from './normalize.js';

/**
 * In-process extraction for one file kind. Only meant to run inside the parser worker
 * (worker.js); everything else should call extractText() from index.js. Parsers are imported
 * lazily so a worker only loads the library it needs.
 */
const LOADERS = {
  pdf: async () => (await import('./pdf.js')).parsePdf,
  docx: async () => (await import('./docx.js')).parseDocx,
  pptx: async () => (await import('./pptx.js')).parsePptx,
  text: async () => (await import('./text.js')).parseText,
  // OCR of scanned PDFs (feature #6): returns extra fields (ocrPages, confidence, languages, …).
  ocr: async () => (await import('./ocr.js')).ocrPdf,
};

/**
 * @param {string} kind  parser kind ('pdf' | 'docx' | 'pptx' | 'text' | 'ocr')
 * @param {string} filePath
 * @param {object} [options]  passed to the parser (OCR: { maxPages, dpi, onProgress })
 * @returns {Promise<{ text: string, pageCount: number|null }>} text already normalised; OCR adds
 *   { ocrPages, skippedPages, confidence, languages }
 */
export async function extractInProcess(kind, filePath, options = {}) {
  const loader = LOADERS[kind];
  if (kind === 'pages') return (await import('./pages.js')).makePages(filePath, options); // pictures, no text
  if (!loader) throw new Error(`Unknown parser kind "${kind}"`);
  const parse = await loader();
  const { text, pageCount, ...extra } = await parse(filePath, options);
  return { ...(kind === 'ocr' ? extra : {}), text: normalizeText(text), pageCount: pageCount ?? null };
}
