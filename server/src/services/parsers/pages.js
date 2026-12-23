/**
 * Pictures of slides and pages for the notes. Only runs inside the parser worker (kind 'pages').
 * A PDF gets one WebP per page; a .pptx has no renderer here, so a slide gets its largest picture.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import JSZip from 'jszip';
import { assertZipWithinLimits, createReadBudget, readZipEntryBuffer, readZipEntryText } from './zipGuard.js';
import { openPdf } from './pdf.js';
import { attributeOf, forEachTag } from './pptx.js';

/** Long side of a stored picture, in pixels. */
export const PAGE_IMAGE_SIDE = 1280;
const QUALITY = 78;
const MAX_IMAGES = 300;
const MAX_MEDIA_BYTES = 15 * 1024 * 1024;

const multiply = (m, n) => [
  m[0] * n[0] + m[2] * n[1],
  m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4],
  m[1] * n[4] + m[3] * n[5] + m[5],
];

/** Pictures [{ key, share of the page }] and the number of drawn shapes of one page. */
export const drawingsOf = ({ fnArray, argsArray }, OPS, pageArea) => {
  const images = [];
  let shapes = 0;
  let matrix = [1, 0, 0, 1, 0, 0];
  const stack = [];
  fnArray.forEach((fn, i) => {
    const args = argsArray[i];
    if (fn === OPS.save) stack.push(matrix);
    else if (fn === OPS.restore) matrix = stack.pop() ?? matrix;
    else if (fn === OPS.transform) matrix = multiply(matrix, args);
    else if (fn === OPS.paintFormXObjectBegin) {
      stack.push(matrix);
      if (args?.[0]) matrix = multiply(matrix, args[0]);
    } else if (fn === OPS.paintFormXObjectEnd) matrix = stack.pop() ?? matrix;
    else if (fn === OPS.constructPath) shapes += 1;
    else if (fn === OPS.paintImageXObject || fn === OPS.paintInlineImageXObject || fn === OPS.paintImageMaskXObject) {
      const share = Math.abs(matrix[0] * matrix[3] - matrix[1] * matrix[2]) / pageArea;
      const size = args?.[1] && typeof args[1] === 'number' ? `${args[1]}x${args[2]}` : `${args?.[0]?.width}x${args?.[0]?.height}`;
      images.push({ key: `${size}@${matrix.map((v) => Math.round(v / 4)).join(',')}`, share: Math.min(1, share) });
    }
  });
  return { images, shapes };
};

/**
 * Pages worth showing as a figure: a picture that is not part of the template (the same on three
 * or more pages), or clearly more drawn shapes than a usual page of this file (diagrams, tables).
 */
export const figurePages = (pages) => {
  const seen = new Map();
  for (const page of pages) for (const key of new Set(page.images.map((i) => i.key))) seen.set(key, (seen.get(key) ?? 0) + 1);
  const repeated = 3;
  const usual = pages.map((p) => p.shapes).sort((a, b) => a - b)[Math.floor(pages.length / 2)] ?? 0;
  return pages
    .filter((page) => {
      const own = page.images.filter((i) => (seen.get(i.key) ?? 0) < repeated).reduce((sum, i) => sum + i.share, 0);
      return own >= 0.1 || page.shapes >= Math.max(26, usual * 3);
    })
    .map((page) => page.number);
};

const canvasOf = async (width, height) => {
  const { createCanvas } = await import('@napi-rs/canvas');
  const canvas = createCanvas(Math.max(1, Math.round(width)), Math.max(1, Math.round(height)));
  const context = canvas.getContext('2d');
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  return { canvas, context };
};

const save = async (canvas, outDir, number) => fs.writeFile(path.join(outDir, `${number}.webp`), await canvas.encode('webp', QUALITY));

const renderPdf = async (filePath, outDir) => {
  const { OPS } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const doc = await openPdf(await fs.readFile(filePath), { disableFontFace: true });
  const pages = [];
  for (let number = 1; number <= Math.min(doc.numPages, MAX_IMAGES); number += 1) {
    const page = await doc.getPage(number);
    const base = page.getViewport({ scale: 1 });
    pages.push({ number, ...drawingsOf(await page.getOperatorList(), OPS, base.width * base.height) });
    const viewport = page.getViewport({ scale: PAGE_IMAGE_SIDE / Math.max(base.width, base.height) });
    const { canvas, context } = await canvasOf(viewport.width, viewport.height);
    await page.render({ canvasContext: context, canvas, viewport }).promise;
    await save(canvas, outDir, number);
    page.cleanup();
  }
  await doc.loadingTask.destroy();
  return { images: pages.map((p) => p.number), figures: figurePages(pages) };
};

const resolveSlideTarget = (target) => {
  const clean = target.startsWith('/') ? target.slice(1) : path.posix.join('ppt/slides', target);
  const normalized = path.posix.normalize(clean);
  return normalized.startsWith('..') ? null : normalized;
};

const readPptx = async (filePath, outDir) => {
  const { loadImage } = await import('@napi-rs/canvas');
  const zip = await JSZip.loadAsync(await fs.readFile(filePath));
  assertZipWithinLimits(zip);
  const budget = createReadBudget();
  const slides = Object.keys(zip.files)
    .map((name) => /^ppt\/slides\/slide(\d+)\.xml$/.exec(name)?.[1])
    .filter(Boolean)
    .map((raw) => ({ raw, num: Number(raw) }))
    .sort((a, b) => a.num - b.num);
  const media = [];
  for (const { raw: slide } of slides) {
    const names = new Set();
    const rels = zip.file(`ppt/slides/_rels/slide${slide}.xml.rels`);
    if (rels) {
      forEachTag(await readZipEntryText(rels, budget), (name, { closing, raw }) => {
        const target = closing || name !== 'Relationship' ? null : attributeOf(raw, 'Target');
        if (target && /\/image$/.test(attributeOf(raw, 'Type') ?? '') && /\.(png|jpe?g|webp|gif)$/i.test(target)) {
          const resolved = resolveSlideTarget(target);
          if (resolved) names.add(resolved);
        }
      });
    }
    media.push(names);
  }
  const uses = new Map();
  for (const names of media) for (const name of names) uses.set(name, (uses.get(name) ?? 0) + 1);
  const images = [];
  for (const [index, names] of media.entries()) {
    if (images.length >= MAX_IMAGES) break;
    let best = null;
    for (const name of names) {
      const file = zip.file(name);
      if (!file || uses.get(name) >= 3 || (file._data?.uncompressedSize ?? 0) > MAX_MEDIA_BYTES) continue;
      const bytes = await readZipEntryBuffer(file, MAX_MEDIA_BYTES).catch(() => null);
      if (!bytes) continue;
      const image = await loadImage(bytes).catch(() => null);
      if (image && image.width >= 240 && image.height >= 160 && (!best || image.width * image.height > best.width * best.height)) best = image;
    }
    if (!best) continue;
    const scale = Math.min(1, PAGE_IMAGE_SIDE / Math.max(best.width, best.height));
    const { canvas, context } = await canvasOf(best.width * scale, best.height * scale);
    context.drawImage(best, 0, 0, canvas.width, canvas.height);
    await save(canvas, outDir, index + 1);
    images.push(index + 1);
  }
  return { images, figures: images };
};

/**
 * Writes `<number>.webp` files into `outDir`.
 * @returns {Promise<{ images: number[], figures: number[] }>} numbers with a picture; those with a figure
 */
export async function makePages(filePath, { source, outDir }) {
  await fs.mkdir(outDir, { recursive: true });
  return source === 'pptx' ? readPptx(filePath, outDir) : renderPdf(filePath, outDir);
}
