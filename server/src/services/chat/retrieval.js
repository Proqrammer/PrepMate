/** Finds the places of the student's materials that answer a question (BM25 over slides and pages). Pure. */
import { isNoiseLine } from '../local/structure.js';
import { contentStems, dedupeKey, splitSentences } from '../local/text.js';

const MARKER_RE = /^-{2,}\s*(Slide|Page)\s+(\d+)\s*-{2,}$/i;
/** Labels with a shadow are in the PDF twice: "DELAY DELAY". */
const DOUBLED_RE = /(?<![\p{L}\p{N}])(\p{L}{4,})(?: \1)+(?![\p{L}\p{N}])/gu;
const MAX_PASSAGE = 1100;
const MIN_PASSAGE = 50;

/** Splits a section at line ends, preferably where a new heading starts: [{ heading, text }]. */
const pieces = (lines) => {
  const out = [];
  let heading = '';
  let piece = null;
  for (const line of lines) {
    const isHeading = /^#{1,6}\s/.test(line);
    const text = line.replace(/^#{1,6}\s+/, '').slice(0, 2 * MAX_PASSAGE);
    if (isHeading) heading = text.slice(0, 200);
    if (!piece || piece.text.length + text.length > MAX_PASSAGE || (isHeading && piece.text.length > 200)) {
      piece = { heading: heading || (out.length ? '' : text.slice(0, 200)), text };
      out.push(piece);
    } else piece.text += `\n${text}`;
  }
  return out;
};

/**
 * @param {Array<{ _id, originalName, text }>} materials
 * @returns {Array<{ material: string, name: string, number: number|null, heading: string, text: string }>}
 */
export const buildPassages = (materials) => {
  const out = [];
  const seen = new Set();
  for (const material of materials) {
    const sections = [{ number: null, lines: [] }];
    for (const raw of String(material.text ?? '').split('\n')) {
      const line = raw.trim();
      const marker = MARKER_RE.exec(line);
      if (marker) sections.push({ number: Number(marker[2]), lines: [] });
      else if (line && !isNoiseLine(line)) sections.at(-1).lines.push(line.replace(DOUBLED_RE, '$1'));
    }
    for (const { number, lines } of sections) {
      for (const { heading, text } of pieces(lines)) {
        const key = dedupeKey(text);
        if (key.length < MIN_PASSAGE || seen.has(key)) continue;
        seen.add(key);
        out.push({ material: String(material._id), name: material.originalName, number, heading, text });
      }
    }
  }
  return out;
};

const K1 = 1.4;
const B = 0.6;

/** Word statistics of the passages, so that several questions can use them. */
export const indexPassages = (passages, lang) => {
  const documents = new Map();
  const entries = passages.map((passage) => {
    const counts = new Map();
    const words = contentStems(passage.text, lang);
    // The title of a slide says what it is about.
    for (const stem of [...words, ...contentStems(passage.heading, lang)]) counts.set(stem, (counts.get(stem) ?? 0) + 1);
    for (const stem of counts.keys()) documents.set(stem, (documents.get(stem) ?? 0) + 1);
    return { passage, counts, length: words.length };
  });
  const average = entries.reduce((sum, e) => sum + e.length, 0) / Math.max(1, entries.length);
  return { entries, documents, average, lang };
};

/** Best passages for the words of `query`: [{ passage, score }]. */
export const searchPassages = ({ entries, documents, average, lang }, query, limit = 6) => {
  const stems = [...new Set(contentStems(query, lang))];
  return entries
    .map(({ passage, counts, length }) => {
      let score = 0;
      let matched = 0;
      for (const stem of stems) {
        const tf = counts.get(stem);
        if (!tf) continue;
        matched += 1;
        const idf = Math.log(1 + (entries.length - documents.get(stem) + 0.5) / (documents.get(stem) + 0.5));
        score += (idf * tf * (K1 + 1)) / (tf + K1 * (1 - B + (B * length) / average));
      }
      return { passage, score: score * (0.5 + (0.5 * matched) / Math.max(1, stems.length)) };
    })
    .filter((hit) => hit.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
};

/** The sentences of a passage that fit the query best, in their original words. */
export const quoteFrom = (text, query, lang, max = 300) => {
  const stems = new Set(contentStems(query, lang));
  const sentences = text.split('\n').flatMap(splitSentences).filter(Boolean);
  if (!sentences.length) return text.slice(0, max);
  const value = (s) => new Set(contentStems(s, lang).filter((stem) => stems.has(stem))).size;
  let first = 0;
  sentences.forEach((s, i) => {
    if (value(s) > value(sentences[first])) first = i;
  });
  let quote = sentences[first];
  for (let i = first + 1; i < sentences.length && quote.length + sentences[i].length < max; i += 1) quote += ` ${sentences[i]}`;
  return quote.length > max ? `${quote.slice(0, max - 1).trimEnd()}…` : quote;
};
