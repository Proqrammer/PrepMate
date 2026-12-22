/**
 * `npm run voices`: downloads the free natural voices (about 700 MB) into VOICES_DIR, once. Files that are
 * already there are only checked. Every file must have the expected SHA-256.
 */
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, rename, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { env } from '../../config/env.js';
import { MODEL_FILES } from './catalog.js';

async function hashOf(file) {
  const hash = createHash('sha256');
  await pipeline(createReadStream(file), hash);
  return hash.digest('hex');
}

const isComplete = async (target, file) => {
  const info = await stat(target).catch(() => null);
  return info?.size === file.size && (await hashOf(target)) === file.sha256;
};

for (const file of Object.values(MODEL_FILES).flat()) {
  const target = path.join(env.VOICES_DIR, file.path);
  if (await isComplete(target, file)) {
    console.log(`ok        ${file.path}`);
    continue;
  }
  console.log(`download  ${file.path} (${(file.size / 1e6).toFixed(1)} MB)`);
  await mkdir(path.dirname(target), { recursive: true });
  const part = `${target}.part`;
  const response = await fetch(file.url);
  if (!response.ok) throw new Error(`${file.url}: HTTP ${response.status}`);
  await pipeline(Readable.fromWeb(response.body), createWriteStream(part));
  if (!(await isComplete(part, file))) {
    await rm(part, { force: true });
    throw new Error(`${file.path}: the downloaded file is damaged. Please try again.`);
  }
  await rename(part, target);
}
console.log(`The natural voices are ready in ${env.VOICES_DIR}`);
