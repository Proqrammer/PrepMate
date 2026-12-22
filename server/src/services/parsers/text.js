import fs from 'node:fs/promises';

/** Plain text and Markdown files, read as UTF-8. */
export const parseText = async (filePath) => {
  const text = await fs.readFile(filePath, 'utf8');
  return { text, pageCount: null };
};
