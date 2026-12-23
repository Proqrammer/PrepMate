import api from './api';

/** Minutes behind UTC (Date#getTimezoneOffset sign): the server uses it for the student's "today". */
export const tzOffset = () => new Date().getTimezoneOffset();

const base = (subjectId) => `/subjects/${subjectId}/flashcards`;

/** All cards of a subject (filtering happens on the client). Resolves to `{ cards, total }`. */
export async function listFlashcards(subjectId, { signal } = {}) {
  const { data } = await api.get(base(subjectId), { params: { tzOffset: tzOffset() }, signal });
  return data;
}

/** Today's study queue of one subject, or of all subjects when `subjectId` is null. */
export async function getFlashcardQueue(subjectId, { limit = 50, signal } = {}) {
  const url = subjectId ? `${base(subjectId)}/queue` : '/flashcards/queue';
  const { data } = await api.get(url, { params: { tzOffset: tzOffset(), limit }, signal });
  return data;
}

export async function getFlashcardStats(subjectId, { signal } = {}) {
  const { data } = await api.get(`${base(subjectId)}/stats`, { params: { tzOffset: tzOffset() }, signal });
  return data.stats;
}

/** Due counts of every subject: `{ subjects, totals, cardCount }`. */
export async function getFlashcardOverview({ signal } = {}) {
  const { data } = await api.get('/flashcards/overview', { params: { tzOffset: tzOffset() }, signal });
  return data;
}

/** rating: 1 Again · 2 Hard · 3 Good · 4 Easy. Resolves to `{ card, leech }`. */
export async function answerFlashcard(cardId, rating, durationMs) {
  const { data } = await api.post(`/flashcards/${cardId}/answer`, { rating, durationMs });
  return data;
}

export async function undoFlashcardAnswer(cardId) {
  const { data } = await api.post(`/flashcards/${cardId}/undo`);
  return data.card;
}

export async function createFlashcard(subjectId, { front, back, topicId }) {
  const { data } = await api.post(base(subjectId), { front, back, topicId: topicId || null });
  return data.card;
}

export async function importFlashcards(subjectId, { cards, topicId }) {
  const { data } = await api.post(`${base(subjectId)}/import`, { cards, topicId: topicId || null });
  return data;
}

/** changes: `{ front?, back?, topicId?, suspended?, reset? }` (text fields only for your own cards). */
export async function updateFlashcard(cardId, changes) {
  const { data } = await api.patch(`/flashcards/${cardId}`, changes);
  return data.card;
}

export async function deleteFlashcard(cardId) {
  await api.delete(`/flashcards/${cardId}`);
}

export async function getDeckSettings(subjectId, { signal } = {}) {
  const { data } = await api.get(`${base(subjectId)}/settings`, { signal });
  return data;
}

export async function updateDeckSettings(subjectId, changes) {
  const { data } = await api.patch(`${base(subjectId)}/settings`, changes);
  return data;
}

const filenameFrom = (header, fallback) => {
  const match = /filename="([^"]+)"/.exec(header ?? '');
  return match?.[1] ?? fallback;
};

/**
 * Downloads the export (`format`: 'anki' | 'csv') of one subject, or of all subjects when `subjectId`
 * is null. The request needs the access token, so the file is fetched and saved via a blob URL.
 */
export async function downloadFlashcards(subjectId, format) {
  const url = subjectId ? `${base(subjectId)}/export` : '/flashcards/export';
  const response = await api.get(url, { params: { format }, responseType: 'blob', timeout: 120_000 });
  const filename = filenameFrom(response.headers['content-disposition'], format === 'csv' ? 'flashcards.csv' : 'flashcards-anki.txt');
  const href = URL.createObjectURL(response.data);
  const link = document.createElement('a');
  link.href = href;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
  return filename;
}
