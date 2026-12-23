import fs from 'node:fs/promises';

const SAMPLE_BYTES = 64 * 1024;

/** A program or a picture that was renamed to .txt: full of control characters. A few stray ones happen in real texts. */
const isBinary = (sample) => {
  let control = 0;
  for (const byte of sample) if ((byte < 32 && !(byte >= 7 && byte <= 13) && byte !== 27) || byte === 127) control += 1;
  return control >= 32 && control > sample.length * 0.05;
};

const readStart = async (filePath) => {
  const file = await fs.open(filePath);
  try {
    const { buffer, bytesRead } = await file.read(Buffer.alloc(SAMPLE_BYTES), 0, SAMPLE_BYTES, 0);
    return buffer.subarray(0, bytesRead);
  } finally {
    await file.close();
  }
};

/** Plain text and Markdown files, read as UTF-8. Throws when the file is not text. */
export const parseText = async (filePath) => {
  if (isBinary(await readStart(filePath))) throw new Error('Not a text file');
  // Decoded by readFile, piece by piece: turning one big buffer into text can crash the process at the memory limit.
  return { text: await fs.readFile(filePath, 'utf8'), pageCount: null };
};
