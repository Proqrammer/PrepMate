import crypto from 'node:crypto';

/**
 * Turns a subject's study pack into flashcard drafts. Pure: no database access.
 *
 * Every draft carries a stable `key` so review history survives regeneration (new topic/question
 * ids, same content): key terms by their normalised text, questions by a hash of type + prompt.
 */

const LETTERS = 'ABCDEFGH';
export const FRONT_MAX = 4000;
export const BACK_MAX = 8000;

/** Lower-case, NFKC, punctuation-insensitive form used for keys and title matching. */
export const normalizeKey = (text) =>
  String(text ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

const hash = (text) => crypto.createHash('sha1').update(text).digest('hex').slice(0, 20);

export const termKey = (term) => `term:${normalizeKey(term).slice(0, 180)}`;
export const questionKey = (question) => `q:${hash(`${question.type}|${normalizeKey(question.prompt)}`)}`;
export const customKey = (id) => `custom:${id}`;

const clip = (text, max) => {
  const value = String(text ?? '').trim();
  return value.length > max ? `${value.slice(0, max - 1).trimEnd()}…` : value;
};

const stripEndPunctuation = (text) => String(text ?? '').trim().replace(/[.!?。！？।]+$/u, '');

/** Card text for an MCQ: prompt + lettered options on the front, letter + answer + explanation on the back. */
export const mcqCardText = (question) => {
  const options = (question.options ?? []).map((option, i) => `${LETTERS[i] ?? i + 1}) ${String(option).trim()}`);
  const front = [String(question.prompt).trim(), options.join('\n')].filter(Boolean).join('\n\n');
  const index = question.correctOptionIndex;
  const correct = Number.isInteger(index) && question.options?.[index] !== undefined
    ? `${LETTERS[index] ?? index + 1}) ${stripEndPunctuation(question.options[index])}`
    : String(question.modelAnswer ?? '').trim();
  const back = [correct, String(question.explanation ?? '').trim()].filter(Boolean).join('\n\n');
  return { front, back };
};

/** Card text for an open question: prompt on the front, model answer on the back. */
export const openCardText = (question) => ({
  front: String(question.prompt).trim(),
  back: String(question.modelAnswer ?? '').trim() || String(question.explanation ?? '').trim(),
});

/**
 * Builds drafts from topics (sorted by `order`) and questions.
 * @returns {Array<{ key, kind, ref, questionType?, topic, topicTitle, front, back, position }>}
 *   (deduplicated by key; the first occurrence in course order wins)
 */
export function buildCardDrafts(topics, questions) {
  const sortedTopics = [...topics].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const topicOrder = new Map(sortedTopics.map((topic, index) => [String(topic._id), index]));
  const topicTitle = new Map(sortedTopics.map((topic) => [String(topic._id), topic.title]));
  const drafts = new Map();
  const add = (draft) => {
    if (!draft.front || !draft.back || drafts.has(draft.key)) return;
    drafts.set(draft.key, { ...draft, front: clip(draft.front, FRONT_MAX), back: clip(draft.back, BACK_MAX) });
  };

  sortedTopics.forEach((topic, t) => {
    (topic.keyTerms ?? []).forEach((keyTerm, i) => {
      if (!normalizeKey(keyTerm.term)) return;
      add({
        key: termKey(keyTerm.term),
        kind: 'term',
        ref: topic._id,
        topic: topic._id,
        topicTitle: topic.title,
        front: String(keyTerm.term).trim(),
        back: String(keyTerm.definition ?? '').trim(),
        // Terms of a topic come before its questions.
        position: t * 10_000 + i,
      });
    });
  });

  const counters = new Map();
  for (const question of questions) {
    if (!normalizeKey(question.prompt)) continue;
    const topicId = question.topic ? String(question.topic) : null;
    const t = topicId && topicOrder.has(topicId) ? topicOrder.get(topicId) : sortedTopics.length;
    const n = counters.get(t) ?? 0;
    counters.set(t, n + 1);
    const isMcq = question.type === 'mcq' && (question.options?.length ?? 0) > 0;
    const text = isMcq ? mcqCardText(question) : openCardText(question);
    add({
      key: questionKey(question),
      kind: 'question',
      questionType: isMcq ? 'mcq' : 'open',
      ref: question._id,
      topic: topicId && topicTitle.has(topicId) ? question.topic : null,
      topicTitle: (topicId && topicTitle.get(topicId)) || '',
      ...text,
      position: t * 10_000 + 5_000 + n,
    });
  }
  return [...drafts.values()];
}

/**
 * Cheap fingerprint of the study pack: changes whenever a topic or question is added, removed,
 * replaced (regeneration) or edited (updatedAt). Used for lazy re-sync.
 */
export const packFingerprint = (topics, questions) => {
  const parts = [
    ...topics.map((t) => `t${t._id}:${new Date(t.updatedAt ?? 0).getTime()}`),
    ...questions.map((q) => `q${q._id}:${new Date(q.updatedAt ?? 0).getTime()}`),
  ].sort();
  return `${topics.length}.${questions.length}.${hash(parts.join('|'))}`;
};
