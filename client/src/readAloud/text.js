/**
 * R3-B read-aloud: turning notes (Markdown) into speakable sentences. Pure functions, no DOM.
 */

/** Markdown → plain text for speech. Lines become separate sentences (list items, headings, table rows). */
export function stripMarkdown(markdown = '') {
  let text = String(markdown ?? '').replace(/\r\n?/g, '\n');
  text = text
    .replace(/```[^\n]*\n([\s\S]*?)```/g, '$1') // fenced code: keep the content
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<\/?[a-z][^>]*>/gi, ' ') // HTML tags
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1') // images → alt text
    .replace(/\[([^\]]+)\]\((?:[^()]|\([^)]*\))*\)/g, '$1') // links → text
    .replace(/\[([^\]]+)\]\[[^\]]*\]/g, '$1') // reference links
    .replace(/^\s{0,3}\[[^\]]+\]:\s*\S+.*$/gm, '') // link definitions
    .replace(/\[\^[^\]]+\]/g, '') // footnote marks
    .replace(/`([^`]+)`/g, '$1') // inline code
    .replace(/^\s{0,3}#{1,6}\s+(.*?)\s*#*\s*$/gm, '$1') // ATX headings
    .replace(/^\s{0,3}(?:[-*_]\s*){3,}$/gm, '') // horizontal rules
    .replace(/^\s{0,3}>\s?/gm, '') // blockquotes
    .replace(/^\s*(?:[-*+]|\d{1,3}[.)])\s+(?:\[[ xX]\]\s+)?/gm, '') // list markers, task boxes
    .replace(/^\s*\|?\s*:?-{2,}:?\s*(?:\|\s*:?-{2,}:?\s*)*\|?\s*$/gm, '') // table separator rows
    .replace(/(\*\*|__)(?=\S)([\s\S]*?\S)\1/g, '$2') // bold
    .replace(/(^|[^\w*])\*(?=\S)([^*\n]*?\S)\*(?!\w)/g, '$1$2') // *italic*
    .replace(/(^|[^\w])_(?=\S)([^_\n]*?\S)_(?![\w])/g, '$1$2') // _italic_ (not snake_case)
    .replace(/~~(.*?)~~/g, '$1')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");

  const lines = text
    .split('\n')
    .map((line) => (line.includes('|') ? line.replace(/\s*\|\s*/g, ', ').replace(/^[,\s]+|[,\s]+$/g, '') : line).replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  // A line without final punctuation still ends a sentence when spoken.
  return lines.map((line) => (/[.!?…:;]["'”’)\]]*$/.test(line) ? line : `${line}.`)).join(' ');
}

// Abbreviations that do not end a sentence (lower-cased, without the final dot).
const ABBREVIATIONS = new Set([
  'e.g', 'i.e', 'etc', 'vs', 'cf', 'dr', 'mr', 'mrs', 'ms', 'prof', 'fig', 'no', 'nr', 'p', 'pp', 'vol', 'ch', 'sec', 'approx', 'incl',
  'st', 'jr', 'sr', 'inc', 'ltd', 'co', 'corp', 'dept', 'univ', 'al', 'ed', 'eds', 'min', 'max', 'mln', 'mlrd', 'tūkst', 'pvz', 'kt',
  'pan', 'proc', 'val', 'g', 'gg', 'см', 'т.е', 'т.д', 'т.п', 'др', 'стр', 'örn', 'vb', 'vs', 'bkz', 'məs', 'və s',
]);

/** Splits plain text into sentences (abbreviations, decimals and initials are kept together). */
export function splitSentences(text = '') {
  const source = String(text).replace(/\s+/g, ' ').trim();
  if (!source) return [];
  const sentences = [];
  let start = 0;
  const re = /[.!?…]+["'”’)\]]*(?=\s+|$)/g;
  let match;
  while ((match = re.exec(source))) {
    const end = match.index + match[0].length;
    const before = source.slice(start, match.index);
    const rawWord = (before.match(/(\S+)$/)?.[1] ?? '').replace(/^[^\p{L}\p{N}]+/u, '');
    const lastWord = rawWord.toLowerCase();
    const next = source.slice(end).trimStart();
    const isDot = match[0].startsWith('.') && match[0].length === 1;
    if (isDot && next) {
      // "e.g." / "Dr." / single initials ("J. Smith") / a lower-case continuation do not end the sentence.
      if (ABBREVIATIONS.has(lastWord.replace(/\.$/, '')) || /^\p{Lu}$/u.test(rawWord) || /^\p{Ll}/u.test(next)) continue;
    }
    sentences.push(source.slice(start, end).trim());
    start = end;
  }
  const rest = source.slice(start).trim();
  if (rest) sentences.push(rest);
  return sentences.filter((s) => /[\p{L}\p{N}]/u.test(s));
}

/**
 * Long sentences are split into chunks of at most `max` characters (Chrome stops speaking an utterance
 * after ~15 s; short utterances also make pause/skip precise). Splits at ; : , then at spaces.
 */
export function chunkSentence(sentence, max = 180) {
  const text = String(sentence).trim();
  if (text.length <= max) return text ? [text] : [];
  const chunks = [];
  let rest = text;
  while (rest.length > max) {
    const window = rest.slice(0, max + 1);
    let cut = -1;
    for (const pattern of [/[;:]\s/g, /,\s/g, /\s[–-]\s/g, /\s/g]) {
      let m;
      let last = -1;
      pattern.lastIndex = 0;
      while ((m = pattern.exec(window))) {
        if (m.index >= max * 0.35) last = m.index + (m[0].trim() ? m[0].trimEnd().length : 0);
      }
      if (last > 0) {
        cut = last;
        break;
      }
    }
    if (cut <= 0) cut = max; // one very long "word" (URL)
    chunks.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) chunks.push(rest);
  return chunks.filter(Boolean);
}

/** Plain text → speech chunks (sentences, long ones split). */
export function speechChunks(text, max = 180) {
  return splitSentences(text).flatMap((sentence) => chunkSentence(sentence, max));
}
