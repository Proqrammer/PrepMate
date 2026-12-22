/**
 * Flashcard export formats. Pure: takes plain card objects, returns text.
 *
 * - Anki: tab-separated "Basic" notes (Front, Back, Tags) with the file headers Anki 2.1.55+ reads
 *   (`#separator:tab`, `#html:true`, `#tags column:3`, `#deck:`, `#columns:`); fields are HTML.
 * - CSV: RFC 4180 with a UTF-8 BOM (opens correctly in Excel/Sheets), plain text plus review state.
 */

const HTML_ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** HTML-escapes text and turns line breaks into <br>; tabs become spaces (they separate fields). */
export const toAnkiField = (text) =>
  String(text ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/[&<>"']/g, (ch) => HTML_ESCAPES[ch])
    .replace(/\t/g, ' ')
    .replace(/\n/g, '<br>');

/** One Anki tag: no spaces (they separate tags), no quotes; keeps letters of every script. */
export const toAnkiTag = (text) =>
  String(text ?? '')
    .normalize('NFKC')
    .trim()
    .replace(/["'`]/g, '')
    .replace(/[\s\u00a0:]+/g, '_')
    .replace(/[^\p{L}\p{N}_\-.&+]/gu, '')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 80);

/** Deck names may contain spaces; "::" builds the hierarchy, so it is removed from user text. */
const deckPart = (text) => String(text ?? '').replace(/::+/g, ':').replace(/[\t\r\n]+/g, ' ').trim() || 'Untitled';

export const cardKindTag = (card) => {
  if (card.source?.kind === 'question') return card.questionType === 'mcq' ? 'mcq' : 'open-question';
  return card.source?.kind === 'custom' ? 'custom' : 'key-term';
};

const tagsFor = (card, subjectName) => {
  const tags = ['PrepMate'];
  const subjectTag = toAnkiTag(subjectName);
  if (subjectTag) tags.push(`PrepMate::${subjectTag}`);
  const topicTag = toAnkiTag(card.topicTitle);
  if (subjectTag && topicTag) tags.push(`PrepMate::${subjectTag}::${topicTag}`);
  tags.push(cardKindTag(card));
  if (card.leech) tags.push('leech');
  return tags.join(' ');
};

/** `root` may contain "::" (our own hierarchy); the subject name is always one level. */
const deckPath = (root, subject) =>
  [...String(root || 'PrepMate').split('::').map(deckPart), ...(subject ? [deckPart(subject)] : [])].join('::');

/**
 * @param {Array<{ front, back, topicTitle, source, questionType?, leech?, subjectName? }>} cards
 * @param {{ deckName: string, subjectName?: string, deckColumn?: boolean }} options
 *   subjectName: default for cards without one; deckColumn: one sub-deck per subject
 *   (`deckName::<subject>`, via a 4th column and `#deck column:4`) instead of one `#deck:` for the file.
 */
export function toAnkiText(cards, { deckName = 'PrepMate', subjectName = '', deckColumn = false } = {}) {
  const lines = [
    '#separator:tab',
    '#html:true',
    deckColumn ? '#columns:Front\tBack\tTags\tDeck' : '#columns:Front\tBack\tTags',
    '#tags column:3',
    deckColumn ? '#deck column:4' : `#deck:${deckPath(deckName, subjectName)}`,
  ];
  for (const card of cards) {
    const subject = card.subjectName ?? subjectName;
    const back = card.topicTitle
      ? `${toAnkiField(card.back)}<br><br><small>${toAnkiField(card.topicTitle)}</small>`
      : toAnkiField(card.back);
    const row = [toAnkiField(card.front), back, tagsFor(card, subject)];
    if (deckColumn) row.push(toAnkiField(deckPath(deckName, subject || 'Untitled')));
    lines.push(row.join('\t'));
  }
  return `${lines.join('\n')}\n`;
}

/** CSV cell: quoted when needed; cells that a spreadsheet would run as a formula are prefixed with '. */
export const toCsvCell = (value) => {
  let text = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

export const CSV_COLUMNS = [
  'front', 'back', 'subject', 'topic', 'type', 'state', 'due', 'interval_days', 'ease', 'reviews', 'lapses', 'suspended',
];

export function toCsvText(cards, { subjectName = '' } = {}) {
  const rows = [CSV_COLUMNS];
  for (const card of cards) {
    rows.push([
      card.front,
      card.back,
      card.subjectName ?? subjectName,
      card.topicTitle ?? '',
      cardKindTag(card),
      card.state ?? 'new',
      card.due ? new Date(card.due).toISOString() : '',
      card.intervalDays ?? 0,
      card.ease ?? '',
      card.reviewCount ?? 0,
      card.lapses ?? 0,
      card.suspended ? 'yes' : 'no',
    ]);
  }
  return `\uFEFF${rows.map((row) => row.map(toCsvCell).join(',')).join('\r\n')}\r\n`;
}

/** Safe ASCII file name stem for Content-Disposition (the UTF-8 name goes in filename*). */
export const fileStem = (name) =>
  String(name ?? 'flashcards')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'flashcards';
