/**
 * Free, offline OCR for scanned PDFs. Only meant to run inside the parser worker (see runner.js
 * `runOcrInWorker`): pages are rendered with pdf.js (legacy build) onto @napi-rs/canvas (prebuilt
 * binaries, no build tools needed) and recognised with tesseract.js (WebAssembly). The language
 * data comes from the @tesseract.js-data/* npm packages, so nothing is downloaded at runtime.
 *
 * Pages that already have a usable text layer keep it; only pages with (almost) no text are
 * recognised. Page count and resolution are capped by the caller.
 */
import fs from 'node:fs/promises';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);

/** A page whose text layer has fewer non-space characters than this is recognised with OCR. */
export const MIN_PAGE_CHARS = 25;
/** Hard cap on the rendered size of one page (protects memory against huge MediaBoxes). */
export const MAX_PAGE_PIXELS = 12_000_000;
const MAX_PAGE_SIDE = 6000;

/** Languages bundled through npm packages (@tesseract.js-data/<code>). */
export const OCR_LANGUAGES = ['eng', 'lit', 'rus'];

const toUrlDir = (dir) => `${dir.split(path.sep).join('/')}/`;

const pdfjsAssets = () => {
  const pkgDir = path.dirname(require.resolve('pdfjs-dist/package.json'));
  return {
    standardFontDataUrl: toUrlDir(path.join(pkgDir, 'standard_fonts')),
    cMapUrl: toUrlDir(path.join(pkgDir, 'cmaps')),
    wasmUrl: toUrlDir(path.join(pkgDir, 'wasm')),
  };
};

const traineddataSource = (code) =>
  path.join(path.dirname(require.resolve(`@tesseract.js-data/${code}/package.json`)), '4.0.0_best_int', `${code}.traineddata.gz`);

/**
 * tesseract.js reads every language from one folder (`langPath`), while each npm data package has
 * its own folder, so the (gzipped) files are copied once into a cache folder. Local disk only.
 */
export const prepareLanguageDir = async (codes = OCR_LANGUAGES, dir = path.join(os.tmpdir(), 'prepmate-tessdata-4.0.0_best_int')) => {
  await fs.mkdir(dir, { recursive: true });
  for (const code of codes) {
    const source = traineddataSource(code);
    const target = path.join(dir, `${code}.traineddata.gz`);
    const [src, dst] = await Promise.all([fs.stat(source), fs.stat(target).catch(() => null)]);
    if (dst && dst.size === src.size) continue;
    const tmp = `${target}.${process.pid}.${Date.now()}.tmp`;
    await fs.copyFile(source, tmp);
    await fs.rename(tmp, target);
  }
  return dir;
};

const nonSpaceLength = (text) => text.replace(/\s+/g, '').length;

/** Joins pdf.js text items the way a reader would see them (line ends kept). */
const textOfItems = (items) => items.map((item) => `${item.str ?? ''}${item.hasEOL ? '\n' : ''}`).join('');

/** Picks the language set for the remaining pages from the text of the first recognised page. */
export const chooseLanguages = (sample) => {
  const letters = sample.match(/\p{L}/gu) ?? [];
  if (letters.length < 20) return OCR_LANGUAGES;
  const cyrillic = letters.filter((ch) => /\p{Script=Cyrillic}/u.test(ch)).length;
  if (cyrillic / letters.length > 0.3) return ['rus', 'eng'];
  const lithuanian = letters.filter((ch) => /[ąčęėįšųūžĄČĘĖĮŠŲŪŽ]/u.test(ch)).length;
  const ltWords = (sample.toLowerCase().match(/(?<![\p{L}])(ir|yra|kad|kaip|arba|būti|tai|su|jo|jų)(?![\p{L}])/gu) ?? []).length;
  if (lithuanian / letters.length > 0.01 || ltWords >= 3) return ['lit', 'eng'];
  return ['eng'];
};

const renderPage = async (page, dpi, createCanvas) => {
  const base = page.getViewport({ scale: 1 });
  let scale = dpi / 72;
  const pixels = base.width * base.height * scale * scale;
  if (pixels > MAX_PAGE_PIXELS) scale *= Math.sqrt(MAX_PAGE_PIXELS / pixels);
  const side = Math.max(base.width, base.height) * scale;
  if (side > MAX_PAGE_SIDE) scale *= MAX_PAGE_SIDE / side;
  const viewport = page.getViewport({ scale });
  const width = Math.max(1, Math.ceil(viewport.width));
  const height = Math.max(1, Math.ceil(viewport.height));
  const canvas = createCanvas(width, height);
  const context = canvas.getContext('2d');
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, width, height);
  await page.render({ canvasContext: context, canvas, viewport }).promise;
  return canvas.toBuffer('image/png');
};

/**
 * Recognises the text of a PDF.
 * @param {string} filePath
 * @param {{ maxPages?: number, dpi?: number, onProgress?: (p: { done: number, total: number, page: number }) => void }} options
 * @returns {Promise<{ text: string, pageCount: number, ocrPages: number, skippedPages: number,
 *   confidence: number|null, languages: string[] }>}
 */
export async function ocrPdf(filePath, { maxPages = 60, dpi = 200, onProgress = () => {} } = {}) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const { createCanvas } = await import('@napi-rs/canvas');
  const Tesseract = require('tesseract.js');

  const data = new Uint8Array(await fs.readFile(filePath));
  const loadingTask = pdfjs.getDocument({
    data,
    ...pdfjsAssets(),
    cMapPacked: true,
    isEvalSupported: false,
    disableFontFace: true,
    useSystemFonts: false,
    enableXfa: false,
    stopAtErrors: false,
    verbosity: 0,
  });
  const doc = await loadingTask.promise;
  let worker = null;
  try {
    const pageCount = doc.numPages;
    const limit = Math.min(pageCount, Math.max(1, maxPages));
    const pages = [];
    for (let number = 1; number <= limit; number += 1) {
      const page = await doc.getPage(number);
      const content = await page.getTextContent();
      const text = textOfItems(content.items);
      pages.push({ number, text, needsOcr: nonSpaceLength(text) < MIN_PAGE_CHARS });
      page.cleanup();
    }
    const toRecognise = pages.filter((p) => p.needsOcr);
    onProgress({ done: 0, total: toRecognise.length, page: toRecognise[0]?.number ?? 0 });

    let languages = OCR_LANGUAGES;
    const confidences = [];
    if (toRecognise.length) {
      const langPath = await prepareLanguageDir();
      worker = await Tesseract.createWorker(languages, Tesseract.OEM.LSTM_ONLY, {
        langPath,
        gzip: true,
        cacheMethod: 'none',
        logger: () => {},
        errorHandler: () => {},
      });
      for (let i = 0; i < toRecognise.length; i += 1) {
        const item = toRecognise[i];
        const page = await doc.getPage(item.number);
        const image = await renderPage(page, dpi, createCanvas);
        page.cleanup();
        const { data: result } = await worker.recognize(image);
        item.text = result.text ?? '';
        if (nonSpaceLength(item.text)) confidences.push(Number(result.confidence) || 0);
        if (i === 0 && toRecognise.length > 1) {
          const chosen = chooseLanguages(item.text);
          if (chosen.join('+') !== languages.join('+')) {
            languages = chosen;
            await worker.reinitialize(languages, Tesseract.OEM.LSTM_ONLY);
          }
        }
        onProgress({ done: i + 1, total: toRecognise.length, page: item.number });
      }
    }

    const confidence = confidences.length
      ? Math.round(confidences.reduce((sum, c) => sum + c, 0) / confidences.length)
      : null;
    return {
      text: pages.map((p) => p.text.trim()).filter(Boolean).join('\n\n'),
      pageCount,
      ocrPages: toRecognise.length,
      skippedPages: pageCount - limit,
      confidence,
      languages: toRecognise.length ? chooseLanguages(toRecognise.map((p) => p.text).join('\n')) : [],
    };
  } finally {
    if (worker) await worker.terminate().catch(() => {});
    await loadingTask.destroy().catch(() => {});
  }
}
