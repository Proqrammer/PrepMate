/**
 * Splits uploaded material text into model-sized chunks without cutting words, keeping track of
 * which materials each chunk came from (used for Topic.sourceMaterials).
 */

const MIN_CHUNK_CHARS = 500;

const normalizeText = (raw) =>
  String(raw ?? '')
    .replace(/\r\n?/g, '\n')
    .replaceAll('\u0000', '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

const headerFor = (name, continued = false) => `=== Material: ${name}${continued ? ' (continued)' : ''} ===`;

/**
 * @param {Array<{ id: any, originalName: string, text: string }>} materials
 * @returns {{ text: string, sections: Array<{ materialId: string, name: string, text: string }> }}
 */
export const buildCorpus = (materials = []) => {
  const sections = [];
  for (const material of materials) {
    const body = normalizeText(material?.text);
    if (!body) continue;
    const name = String(material.originalName || 'Untitled material').replace(/\s+/g, ' ').trim();
    sections.push({ materialId: String(material.id ?? material._id ?? ''), name, text: body });
  }
  const text = sections.map((s) => `${headerFor(s.name)}\n\n${s.text}`).join('\n\n');
  return { text, sections };
};

/** Splits a block on paragraph-like boundaries: blank lines, form feeds and slide/page markers. */
const splitBlocks = (text) =>
  text
    .split(/\n\s*\n|\f|\n(?=(?:-{2,}|={2,}|#{1,3})\s*(?:slide|page|lecture|chapter)\b)/i)
    .map((b) => b.trim())
    .filter(Boolean);

/**
 * Hard-splits an over-long block at sentence ends, then line breaks, then spaces — never inside a
 * word unless a single "word" is longer than maxChars.
 */
export const hardSplit = (block, maxChars) => {
  const pieces = [];
  let rest = block;
  while (rest.length > maxChars) {
    const window = rest.slice(0, maxChars + 1);
    const minCut = Math.floor(maxChars * 0.5);
    let cut = -1;
    const sentenceRe = /[.!?…;:](?=\s)/g;
    for (const m of window.matchAll(sentenceRe)) if (m.index >= minCut && m.index < maxChars) cut = m.index + 1;
    if (cut === -1) {
      const nl = window.lastIndexOf('\n', maxChars);
      if (nl >= minCut) cut = nl;
    }
    if (cut === -1) {
      const sp = window.lastIndexOf(' ', maxChars);
      if (sp > 0) cut = sp;
    }
    if (cut <= 0) cut = maxChars;
    pieces.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) pieces.push(rest);
  return pieces.filter(Boolean);
};

/**
 * @param {ReturnType<typeof buildCorpus> | string} corpus
 * @param {number} maxChars
 * @returns {Array<{ index: number, text: string, materialIds: string[], materialNames: string[] }>}
 */
export const chunkText = (corpus, maxChars = 12000) => {
  const limit = Math.max(MIN_CHUNK_CHARS, Math.floor(Number(maxChars) || 12000));
  const sections =
    typeof corpus === 'string'
      ? [{ materialId: '', name: '', text: normalizeText(corpus) }]
      : (corpus?.sections ?? []);

  const chunks = [];
  let current = null;

  const flush = () => {
    if (current && current.parts.length) {
      chunks.push({
        index: chunks.length,
        text: current.parts.join('\n\n'),
        materialIds: [...current.ids].filter(Boolean),
        materialNames: [...current.names].filter(Boolean),
      });
    }
    current = null;
  };

  const open = () => {
    current = { parts: [], size: 0, ids: new Set(), names: new Set() };
  };

  const append = (piece, section) => {
    const extra = (current.parts.length ? 2 : 0) + piece.length;
    current.parts.push(piece);
    current.size += extra;
    current.ids.add(section.materialId);
    current.names.add(section.name);
  };

  for (const section of sections) {
    if (!section.text) continue;
    const header = section.name ? headerFor(section.name) : '';
    const contHeader = section.name ? headerFor(section.name, true) : '';
    // Keep room for a header in every chunk so headers never push a chunk over the limit.
    const bodyLimit = Math.max(MIN_CHUNK_CHARS / 2, limit - contHeader.length - 2);
    const pieces = splitBlocks(section.text).flatMap((b) => (b.length > bodyLimit ? hardSplit(b, bodyLimit) : [b]));

    let headerWritten = false;
    for (const piece of pieces) {
      const needHeader = section.name && (!current || !current.names.has(section.name));
      const headerText = needHeader ? (headerWritten ? contHeader : header) : '';
      const cost = (headerText ? headerText.length + 2 : 0) + piece.length + (current?.parts.length ? 2 : 0);
      if (current && current.size + cost > limit) flush();
      if (!current) open();
      if (section.name && !current.names.has(section.name)) {
        append(headerWritten ? contHeader : header, section);
        headerWritten = true;
      }
      append(piece, section);
    }
  }
  flush();
  return chunks;
};
