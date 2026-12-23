/**
 * Copying a shared set into one of the member's own subjects (W3 #13):
 * - mode 'questions': multiple-choice and open items become practice questions of the subject
 *   (Question with `origin`, so they also show up as flashcards through the normal sync and are kept
 *   by regeneration); exam-question outlines become custom flashcards.
 * - mode 'flashcards': every item becomes a custom flashcard.
 * Items already copied from the same set (same prompt) are skipped.
 */
import { Flashcard, Question, Subject, Topic } from '../../models/index.js';
import { ApiError } from '../../utils/ApiError.js';
import { createCustomCardsBatch } from '../flashcard.service.js';
import { loadSetForMember } from './sharedSet.service.js';

const titleKey = (title) => String(title ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
const letters = 'ABCDEFGH';
const clip = (text, max) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

export function cardTextFor(item) {
  if (item.kind === 'mcq') {
    const options = item.options.map((option, i) => `${letters[i]}) ${option}`).join('\n');
    const correct = item.options[item.correctOptionIndex] ?? '';
    const back = [`${letters[item.correctOptionIndex] ?? '?'}) ${correct}`, item.explanation].filter(Boolean).join('\n\n');
    return { front: clip(`${item.prompt}\n\n${options}`, 4000), back: clip(back, 8000) };
  }
  if (item.kind === 'open') {
    return { front: clip(item.prompt, 4000), back: clip(item.modelAnswer || item.explanation || '—', 8000) };
  }
  const front = [item.prompt, ...(item.parts ?? []).map((p) => `• ${p}`)].join('\n');
  const back = [
    ...(item.keyTerms ?? []).map((t) => `${t.term}: ${t.definition}`),
    ...(item.points ?? []).map((p) => `• ${p.text}`),
  ].join('\n');
  return { front: clip(front, 4000), back: clip(back || '—', 8000) };
}

export async function copySetToSubject(userId, setId, { subjectId, mode, indexes }) {
  const set = await loadSetForMember(userId, setId);
  const subject = await Subject.findOne({ _id: subjectId, owner: userId }, { _id: 1 }).lean();
  if (!subject) throw ApiError.notFound('Subject not found');
  const wanted = indexes?.length ? new Set(indexes) : null;
  const items = set.items.map((item, index) => ({ ...item, index })).filter((item) => !wanted || wanted.has(item.index));
  if (!items.length) throw ApiError.badRequest('Nothing to copy');

  const scope = { owner: userId, subject: subject._id };
  const topics = await Topic.find(scope, { title: 1 }).lean();
  const topicByTitle = new Map(topics.map((t) => [titleKey(t.title), t._id]));
  const [existingQuestions, existingCards] = await Promise.all([
    Question.find({ ...scope, 'origin.set': set._id }, { prompt: 1 }).lean(),
    Flashcard.find({ ...scope, 'source.kind': 'custom' }, { front: 1 }).lean(),
  ]);
  const questionPrompts = new Set(existingQuestions.map((q) => q.prompt));
  const cardFronts = new Set(existingCards.map((c) => c.front));

  const result = { questions: 0, flashcards: 0, skipped: 0 };
  const newQuestions = [];
  const newCards = [];
  for (const item of items) {
    const topic = topicByTitle.get(titleKey(item.topicTitle)) ?? null;
    if (mode === 'questions' && item.kind !== 'outline') {
      if (questionPrompts.has(item.prompt)) {
        result.skipped += 1;
        continue;
      }
      questionPrompts.add(item.prompt);
      newQuestions.push({
        ...scope,
        topic,
        type: item.kind,
        prompt: item.prompt,
        options: item.kind === 'mcq' ? item.options : [],
        correctOptionIndex: item.kind === 'mcq' ? item.correctOptionIndex : null,
        modelAnswer: item.modelAnswer ?? '',
        explanation: item.explanation ?? '',
        origin: { kind: 'shared_set', set: set._id, setTitle: set.title, sharedByName: set.sharedByName, topicTitle: item.topicTitle ?? '' },
      });
      continue;
    }
    const { front, back } = cardTextFor(item);
    if (cardFronts.has(front)) {
      result.skipped += 1;
      continue;
    }
    cardFronts.add(front);
    newCards.push({ front, back, topicId: topic ? String(topic) : null });
  }
  if (newCards.length) {
    const created = await createCustomCardsBatch(userId, subject._id, newCards);
    result.flashcards = created.length;
  }
  if (newQuestions.length) {
    await Question.insertMany(newQuestions);
    result.questions = newQuestions.length;
  }
  return result;
}

/**
 * After a regeneration replaced the topics: copied questions follow their topic by title
 * (origin.topicTitle), or lose the link when no topic of that title exists any more.
 */
export async function relinkCopiedQuestions(ownerId, subjectId) {
  const copied = await Question.find({ owner: ownerId, subject: subjectId, 'origin.kind': 'shared_set' }, { topic: 1, origin: 1 }).lean();
  if (!copied.length) return 0;
  const topics = await Topic.find({ owner: ownerId, subject: subjectId }, { title: 1 }).lean();
  const ids = new Set(topics.map((t) => String(t._id)));
  const byTitle = new Map(topics.map((t) => [titleKey(t.title), t._id]));
  let changed = 0;
  for (const q of copied) {
    if (q.topic && ids.has(String(q.topic))) continue;
    const next = byTitle.get(titleKey(q.origin?.topicTitle)) ?? null;
    if (String(next) === String(q.topic)) continue;
    await Question.updateOne({ _id: q._id }, { $set: { topic: next } });
    changed += 1;
  }
  return changed;
}

