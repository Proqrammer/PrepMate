/**
 * `npm run matching`: downloads the optional search model (about 135 MB) into uploads/models, once. Files that
 * are already there are only checked. Every file must have the expected size and hash.
 */
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, rename, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { MODEL_FILES, modelsDir } from './model.js';

async function isComplete(target, file) {
  const info = await stat(target).catch(() => null);
  if (info?.size !== file.size) return false;
  const hash = createHash(file.sha256 ? 'sha256' : 'sha1');
  if (file.gitHash) hash.update(`blob ${file.size}\0`);
  await pipeline(createReadStream(target), hash);
  return hash.digest('hex') === (file.sha256 ?? file.gitHash);
}

const dir = modelsDir();
for (const file of MODEL_FILES) {
  const target = path.join(dir, file.path);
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
console.log(`The search model is ready in ${dir}`);
