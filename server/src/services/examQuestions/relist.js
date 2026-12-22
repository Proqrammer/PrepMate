/** Reading a question list again: which stored questions stay, which are new and which are gone. Pure. */
import { dedupeKey } from '../local/text.js';

export const textKey = (q) => dedupeKey(`${q.text} ${(q.parts ?? []).join(' ')}`);

/**
 * A question with the same text keeps its record, so everything linked to its id (answers, confidence, recall
 * progress, attempts) stays with it.
 * @param {Array<{ text, parts? }>} parsed  the list as it was read now
 * @param {{ previous?: Array, elsewhere?: Array }} stored  questions this list had, and the subject's other questions
 * @returns {{ items: Array<{ question: object, same: object|null }>, gone: Array, added: number }}
 */
export const planList = (parsed, { previous = [], elsewhere = [] } = {}) => {
  const known = new Map([...elsewhere, ...previous].map((p) => [textKey(p), p]));
  const items = parsed.map((question) => {
    const key = textKey(question);
    const same = known.get(key) ?? null;
    known.delete(key);
    return { question, same };
  });
  const kept = new Set(items.filter((x) => x.same).map((x) => String(x.same._id)));
  return { items, gone: previous.filter((p) => !kept.has(String(p._id))), added: items.length - kept.size };
};
