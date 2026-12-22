/**
 * Pictures of the slides and pages of a material, shown next to the notes. They are made in the
 * background after an upload and kept on this computer (PAGES_DIR/<material id>/<number>.webp); the
 * uploaded file itself is deleted as soon as they are ready.
 */
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { env } from '../config/env.js';
import { Material } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { logger } from '../utils/logger.js';
import { runPagesInWorker } from './parsers/runner.js';

const PAGE_KINDS = new Set(['pdf', 'pptx']);
const INCOMING = 'incoming-';

export const pagesDir = (materialId) => path.join(env.PAGES_DIR, String(materialId));

/** Copy of an uploaded file that outlives the request, or null for files without pages. */
export async function keepFileForPages(filePath, kind) {
  if (!PAGE_KINDS.has(kind)) return null;
  await fs.mkdir(env.PAGES_DIR, { recursive: true });
  const target = path.join(env.PAGES_DIR, `${INCOMING}${randomUUID()}.${kind}`);
  await fs.copyFile(filePath, target);
  return target;
}

export const removePageImages = (materialIds) => Promise.all(materialIds.map((id) => fs.rm(pagesDir(id), { recursive: true, force: true })));

/** Makes the pictures of one material and deletes `filePath`. Never throws. */
export async function makePageImages({ materialId, filePath, kind }) {
  try {
    const pages = await runPagesInWorker(filePath, { source: kind, outDir: pagesDir(materialId) });
    const { matchedCount } = await Material.updateOne({ _id: materialId }, { $set: { pages } }, { timestamps: false });
    if (!matchedCount) await removePageImages([materialId]); // deleted meanwhile
    return pages;
  } catch (err) {
    logger.warn('The pictures of a material could not be made', { material: String(materialId), error: err.message });
    await removePageImages([materialId]).catch(() => {});
    return null;
  } finally {
    await fs.rm(filePath, { force: true }).catch(() => {});
  }
}

/** Path of one picture; 404 unless the material belongs to the user and has it. */
export async function getPageImage(userId, materialId, number) {
  const material = await Material.findOne({ _id: materialId, owner: userId }, { pages: 1 }).lean();
  if (!material?.pages?.images?.includes(number)) throw ApiError.notFound('Picture not found');
  const file = path.join(pagesDir(materialId), `${number}.webp`);
  await fs.access(file).catch(() => {
    throw ApiError.notFound('Picture not found');
  });
  return file;
}

/** Removes uploads whose pictures were not finished before the server stopped. */
export async function cleanupIncomingPages() {
  const names = await fs.readdir(env.PAGES_DIR).catch(() => []);
  await Promise.all(names.filter((name) => name.startsWith(INCOMING)).map((name) => fs.rm(path.join(env.PAGES_DIR, name), { force: true })));
}
