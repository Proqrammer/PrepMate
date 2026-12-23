const MAX_IMPORT_CARDS = 200;
const HEADER_RE = /^(front|question|term|prompt)\b/i;
const BACK_HEADER_RE = /^(back|answer|definition|explanation)\b/i;

const cleanCell = (raw) =>
  String(raw ?? '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/?(?:div|p)>/gi, '\n')
    .replace(/\r/g, '')
    .trim();

/** RFC-4180-style CSV parser for two-column (or multi-column) flashcard sheets. */
function parseCsvRows(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell.length || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

/**
 * Parses pasted or uploaded flashcard text (Anki tab-separated .txt, CSV, or lines separated by
 * `::`, `;`, or `\t`) into `{ cards: [{ front, back }], truncated: boolean }`.
 */
export function parseFlashcardImport(input) {
  const text = String(input ?? '').replace(/^\uFEFF/, '').trim();
  if (!text) return { cards: [], truncated: false };

  const lines = text.split(/\r?\n/).filter((line) => line.trim() && !line.trim().startsWith('#'));
  if (!lines.length) return { cards: [], truncated: false };

  let pairs;
  const hasTabs = lines.some((line) => line.includes('\t'));
  const hasDoubleColon = !hasTabs && lines.some((line) => line.includes('::'));
  const hasSemicolon = !hasTabs && !hasDoubleColon && lines.some((line) => line.includes(';'));

  if (hasTabs) {
    pairs = lines.map((line) => {
      const idx = line.indexOf('\t');
      if (idx < 0) return null;
      return [line.slice(0, idx), line.slice(idx + 1).split('\t')[0]];
    });
  } else if (hasDoubleColon) {
    pairs = lines.map((line) => {
      const idx = line.indexOf('::');
      if (idx < 0) return null;
      return [line.slice(0, idx), line.slice(idx + 2)];
    });
  } else if (hasSemicolon) {
    pairs = lines.map((line) => {
      const idx = line.indexOf(';');
      if (idx < 0) return null;
      return [line.slice(0, idx), line.slice(idx + 1)];
    });
  } else {
    pairs = parseCsvRows(lines.join('\n')).map((row) => (row.length >= 2 ? [row[0], row[1]] : null));
  }

  const cleaned = pairs
    .filter(Boolean)
    .map(([front, back]) => ({ front: cleanCell(front).slice(0, 4000), back: cleanCell(back).slice(0, 8000) }))
    .filter((card) => card.front && card.back);

  if (cleaned.length > 1 && HEADER_RE.test(cleaned[0].front) && BACK_HEADER_RE.test(cleaned[0].back)) {
    cleaned.shift();
  }

  return {
    cards: cleaned.slice(0, MAX_IMPORT_CARDS),
    truncated: cleaned.length > MAX_IMPORT_CARDS,
  };
}
