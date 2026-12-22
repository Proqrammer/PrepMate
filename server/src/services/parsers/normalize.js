import { env } from '../../config/env.js';

/**
 * Cleans extracted text: unifies line endings, strips null bytes and other control characters,
 * collapses runs of spaces and blank lines, and truncates to env.MAX_MATERIAL_CHARS.
 */
export const normalizeText = (raw, maxChars = env.MAX_MATERIAL_CHARS) => {
  let text = String(raw ?? '')
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    // Control characters except tab and newline (includes null bytes).
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/[\u00A0\u2000-\u200A\u202F\u205F\u3000]/g, ' ')
    .replace(/[\u200B\u2060\uFEFF]/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  if (text.length > maxChars) {
    text = text.slice(0, maxChars);
    // Avoid leaving a lone high surrogate at the cut.
    if (/[\uD800-\uDBFF]$/.test(text)) text = text.slice(0, -1);
    text = text.trimEnd();
  }
  return text;
};
