/** Text preparation for the natural voices. */

// Azerbaijani letters Turkish does not have → the closest Turkish letter, so the Turkish voice says the word.
const NEAR_TURKISH = { ə: 'e', Ə: 'E', x: 'h', X: 'H', q: 'g', Q: 'G' };
export const respellAzerbaijani = (text) => text.replace(/[əxq]/gi, (letter) => NEAR_TURKISH[letter] ?? letter);

const SYMBOLS = { '–': '-', '‑': '-', '—': '-', '“': '"', '”': '"', '„': '"', '‘': "'", '’': "'", '´': "'", '`': "'" };

/** Without signs a speech engine would stumble over (brackets, reference numbers, control symbols). */
export function plainText(text) {
  const out = text
    .replace(/\[\d+(?:\s*[,–-]\s*\d+)*\]/g, ' ') // [3] and [2, 5]: reference numbers
    .replace(/\p{Emoji_Presentation}/gu, ' ')
    .replace(/[–‑—“”„‘’´`]/g, (symbol) => SYMBOLS[symbol])
    .replace(/[_[\]|/#→←•<>♥☆♡©\\]/g, ' ')
    .replace(/\s+([,.!?;:])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
  return /[.!?;:,'")}…»]$/.test(out) ? out : `${out}.`;
}

/** The text with the language marks Supertonic expects. */
export function supertonicText(text, lang) {
  const tag = lang === 'az' ? 'tr' : lang;
  return `<${tag}>${plainText(lang === 'az' ? respellAzerbaijani(text) : text).normalize('NFKD')}</${tag}>`;
}
