import mongoose from 'mongoose';
import { Flashcard, FlashcardDeck, FlashcardReview, Question, Subject, Topic } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { logger } from '../utils/logger.js';
import {
  answerCard,
  cardBucket,
  DAY_MS,
  dayBounds,
  DEFAULT_SETTINGS,
  interleave,
  LEARN_AHEAD_MS,
  MATURE_DAYS,
  newCardState,
  previewAnswers,
  resolveSettings,
} from './flashcards/scheduler.js';
import { translateFixed } from './local/translateFixed.js';
import { buildCardDrafts, customKey, normalizeKey, packFingerprint } from './flashcards/sources.js';
import { fileStem, toAnkiText, toCsvText } from './flashcards/export.js';
import { assertSubjectOwned, getOwnedSubject } from './subject.service.js';

const trusted = (filter) => mongoose.trusted(filter);
const oid = (id) => new mongoose.Types.ObjectId(String(id));
const LEARNING_STATES = ['learning', 'relearning'];
const UNDO_WINDOW_MS = 60 * 60 * 1000;
const RETENTION_WINDOW_DAYS = 30;
const MAX_LIST = 5000;
export const MAX_CUSTOM_CARDS_PER_SUBJECT = 2000;
export const SYNC_WRITE_BATCH = 50;
const cardNotFound = () => ApiError.notFound('Flashcard not found');

const isDuplicateKeyError = (err) =>
  err?.code === 11000 || (Array.isArray(err?.writeErrors) && err.writeErrors.length > 0 && err.writeErrors.every((e) => (e.code ?? e.err?.code) === 11000));

// ---------------------------------------------------------------------------
// Decks and settings
// ---------------------------------------------------------------------------

/** The subject's deck document (created on first use; concurrent creation is resolved by the unique index). */
export async function getDeck(userId, subjectId) {
  const filter = { owner: userId, subject: subjectId };
  const existing = await FlashcardDeck.findOne(filter);
  if (existing) return existing;
  try {
    return await FlashcardDeck.create({ ...filter, settings: {} });
  } catch (err) {
    if (!isDuplicateKeyError(err)) throw err;
    return FlashcardDeck.findOne(filter);
  }
}

const plainSettings = (deck) => {
  const raw = deck?.settings ? (typeof deck.settings.toObject === 'function' ? deck.settings.toObject() : deck.settings) : {};
  return resolveSettings(raw);
};

/** Settings shown to / edited by the student (the rest of DEFAULT_SETTINGS stays fixed). */
export const EDITABLE_SETTINGS = [
  'newPerDay',
  'reviewsPerDay',
  'learningSteps',
  'relearningSteps',
  'graduatingInterval',
  'easyInterval',
  'maximumInterval',
  'startingEase',
  'easyBonus',
  'leechThreshold',
];

const publicSettings = (settings) => Object.fromEntries(EDITABLE_SETTINGS.map((key) => [key, settings[key]]));

export async function getSettings(userId, subjectId) {
  await assertSubjectOwned(userId, subjectId);
  const deck = await getDeck(userId, subjectId);
  return { settings: publicSettings(plainSettings(deck)), defaults: publicSettings(DEFAULT_SETTINGS) };
}

export async function updateSettings(userId, subjectId, changes) {
  await assertSubjectOwned(userId, subjectId);
  const deck = await getDeck(userId, subjectId);
  const merged = { ...plainSettings(deck), ...changes };
  if (merged.easyInterval < merged.graduatingInterval) {
    throw ApiError.badRequest('The easy interval must be at least the graduating interval', [
      { location: 'body', path: 'easyInterval', message: 'Must be at least the graduating interval', code: 'too_small' },
    ]);
  }
  const $set = Object.fromEntries(Object.entries(changes).map(([key, value]) => [`settings.${key}`, value]));
  await FlashcardDeck.updateOne({ _id: deck._id }, { $set });
  return { settings: publicSettings(merged), defaults: publicSettings(DEFAULT_SETTINGS) };
}

// ---------------------------------------------------------------------------
// Sync with the study pack
// ---------------------------------------------------------------------------

const differs = (a, b) => String(a ?? '') !== String(b ?? '');

/**
 * Brings the subject's derived cards in line with its current topics and questions.
 * Cheap when nothing changed (fingerprint of ids + updatedAt). Cards are matched by their stable key,
 * so review history survives regeneration; cards whose source disappeared are hidden (orphaned),
 * or deleted when they were never reviewed. Custom cards are re-linked to a topic with the same title.
 * @returns {Promise<{ changed: boolean, added: number, updated: number, orphaned: number, removed: number }>}
 */
export async function syncSubjectCards(userId, subjectId, { force = false, deck: knownDeck } = {}) {
  const scope = { owner: userId, subject: subjectId };
  const [topicStamps, questionStamps, deck] = await Promise.all([
    Topic.find(scope).select({ _id: 1, updatedAt: 1 }).lean(),
    Question.find(scope).select({ _id: 1, updatedAt: 1 }).lean(),
    knownDeck ?? getDeck(userId, subjectId),
  ]);
  const fingerprint = packFingerprint(topicStamps, questionStamps);
  const result = { changed: false, added: 0, updated: 0, orphaned: 0, removed: 0 };
  if (!force && deck.sourceFingerprint === fingerprint) return result;

  const [topics, questions, existing] = await Promise.all([
    Topic.find(scope).select({ title: 1, order: 1, keyTerms: 1 }).sort({ order: 1 }).lean(),
    Question.find(scope)
      .select({ type: 1, prompt: 1, options: 1, correctOptionIndex: 1, modelAnswer: 1, explanation: 1, topic: 1 })
      .sort({ createdAt: 1, _id: 1 })
      .lean(),
    Flashcard.find(scope)
      .select({ source: 1, front: 1, back: 1, topic: 1, topicTitle: 1, position: 1, questionType: 1, orphaned: 1, reviewCount: 1 })
      .lean(),
  ]);
  const settings = plainSettings(deck);
  const drafts = buildCardDrafts(topics, questions);
  const byKey = new Map(existing.map((card) => [card.source.key, card]));
  const draftKeys = new Set(drafts.map((d) => d.key));
  const updates = [];
  const inserts = [];
  const toDelete = [];

  for (const draft of drafts) {
    const card = byKey.get(draft.key);
    if (!card) {
      const fresh = newCardState(settings);
      delete fresh.due;
      delete fresh.lastReviewedAt;
      inserts.push({
        ...scope,
        topic: draft.topic ?? null,
        topicTitle: draft.topicTitle ?? '',
        source: { kind: draft.kind, ref: draft.ref ?? null, key: draft.key },
        questionType: draft.questionType ?? null,
        front: draft.front,
        back: draft.back,
        position: draft.position,
        ...fresh,
      });
      continue;
    }
    if (card.source.kind === 'custom') continue; // a custom card can never share a derived key
    const $set = {};
    if (differs(card.front, draft.front)) $set.front = draft.front;
    if (differs(card.back, draft.back)) $set.back = draft.back;
    if (differs(card.topic, draft.topic)) $set.topic = draft.topic ?? null;
    if (differs(card.topicTitle, draft.topicTitle)) $set.topicTitle = draft.topicTitle ?? '';
    if (card.position !== draft.position) $set.position = draft.position;
    if (differs(card.source.ref, draft.ref)) $set['source.ref'] = draft.ref ?? null;
    if (differs(card.questionType, draft.questionType)) $set.questionType = draft.questionType ?? null;
    if (card.orphaned) $set.orphaned = false;
    if (Object.keys($set).length) updates.push({ updateOne: { filter: { _id: card._id }, update: { $set } } });
  }

  const topicIds = new Set(topics.map((t) => String(t._id)));
  const topicByTitle = new Map(topics.map((t) => [normalizeKey(t.title), t]));
  for (const card of existing) {
    if (card.source.kind === 'custom') {
      if (card.topic && !topicIds.has(String(card.topic))) {
        const match = topicByTitle.get(normalizeKey(card.topicTitle));
        updates.push({
          updateOne: {
            filter: { _id: card._id },
            update: { $set: match ? { topic: match._id, topicTitle: match.title } : { topic: null } },
          },
        });
      }
      continue;
    }
    if (draftKeys.has(card.source.key) || card.orphaned) continue;
    if (!card.reviewCount) toDelete.push(card._id);
    else updates.push({ updateOne: { filter: { _id: card._id }, update: { $set: { orphaned: true } } } });
  }

  if (inserts.length) {
    try {
      const inserted = await Flashcard.insertMany(inserts, { ordered: false });
      result.added = inserted.length;
    } catch (err) {
      // A concurrent sync inserted some of the same keys first: theirs are kept.
      if (!isDuplicateKeyError(err)) throw err;
      result.added = err.insertedDocs?.length ?? 0;
    }
  }
  if (updates.length) {
    // Small batches: one update command with 100+ statements locks up FerretDB's SQLite backend
    // (seen after a regeneration re-linked ~160 cards); MongoDB is unaffected either way.
    for (let i = 0; i < updates.length; i += SYNC_WRITE_BATCH) {
      await Flashcard.bulkWrite(updates.slice(i, i + SYNC_WRITE_BATCH), { ordered: false });
    }
    result.updated = updates.length;
  }
  if (toDelete.length) {
    await Flashcard.deleteMany({ ...scope, _id: trusted({ $in: toDelete }) });
    result.removed = toDelete.length;
  }
  result.orphaned = updates.filter((u) => u.updateOne.update.$set.orphaned === true).length;
  result.changed = Boolean(result.added || result.updated || result.removed);

  await FlashcardDeck.updateOne({ _id: deck._id }, { $set: { sourceFingerprint: fingerprint, syncedAt: new Date() } });
  if (result.changed) logger.info('Flashcards synced', { subject: String(subjectId), ...result });
  return result;
}

/** Owner check; returns the deck without syncing. */
export async function prepareDeck(userId, subjectId) {
  await assertSubjectOwned(userId, subjectId);
  return getDeck(userId, subjectId);
}

/** Owner check + lazy sync; returns the deck. */
const prepareSubject = async (userId, subjectId) => {
  await assertSubjectOwned(userId, subjectId);
  const deck = await getDeck(userId, subjectId);
  await syncSubjectCards(userId, subjectId, { deck });
  return deck;
};

/** Every subject of the user (id + name), synced, with its deck. */
const prepareAllSubjects = async (userId) => {
  const subjects = await Subject.find({ owner: userId, archived: mongoose.trusted({ $ne: true }) }).select({ name: 1 }).sort({ createdAt: -1 }).lean();
  return Promise.all(
    subjects.map(async (subject) => {
      const deck = await getDeck(userId, subject._id);
      await syncSubjectCards(userId, subject._id, { deck });
      return { subject, deck, settings: plainSettings(deck) };
    }),
  );
};

// ---------------------------------------------------------------------------
// Serialisation
// ---------------------------------------------------------------------------

/** Client view of a card: plain JSON + bucket, editability and (optionally) the answer-button preview. */
export const serializeCard = (card, { settings, now, subjectName, withPreview = false } = {}) => {
  const plain = typeof card.toJSON === 'function' ? card.toJSON() : { ...card, id: String(card._id) };
  delete plain._id;
  delete plain.__v;
  plain.subject = String(plain.subject);
  plain.topic = plain.topic ? String(plain.topic) : null;
  plain.source = { kind: plain.source.kind, ref: plain.source.ref ? String(plain.source.ref) : null };
  plain.bucket = cardBucket(plain);
  plain.editable = plain.source.kind === 'custom';
  if (subjectName !== undefined) plain.subjectName = subjectName;
  if (withPreview) plain.preview = previewAnswers(card, { now, settings });
  return plain;
};

// ---------------------------------------------------------------------------
// Listing
// ---------------------------------------------------------------------------

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Filters: topicId, kind (term|question|custom), state (new|learning|young|mature|review|due|suspended|leech), q (text). */
export async function listCards(userId, subjectId, { topicId, kind, state, q } = {}, { now = new Date(), tzOffset = 0 } = {}) {
  const deck = await prepareSubject(userId, subjectId);
  const settings = plainSettings(deck);
  const filter = { owner: userId, subject: subjectId, orphaned: false };
  if (topicId) filter.topic = topicId;
  if (kind) filter['source.kind'] = kind;
  if (state === 'suspended') filter.suspended = true;
  else if (state === 'leech') filter.leech = true;
  else if (state) filter.suspended = false;
  if (state === 'new') filter.state = 'new';
  if (state === 'learning') filter.state = trusted({ $in: LEARNING_STATES });
  if (state === 'review') filter.state = 'review';
  if (state === 'young') Object.assign(filter, { state: 'review', intervalDays: trusted({ $lt: MATURE_DAYS }) });
  if (state === 'mature') Object.assign(filter, { state: 'review', intervalDays: trusted({ $gte: MATURE_DAYS }) });
  if (state === 'due') {
    filter.state = trusted({ $ne: 'new' });
    filter.due = trusted({ $lt: dayBounds(now, tzOffset).end });
  }
  if (q) {
    const pattern = new RegExp(escapeRegex(q.trim()), 'i');
    filter.$or = [{ front: pattern }, { back: pattern }];
  }
  const [cards, total] = await Promise.all([
    Flashcard.find(filter).sort({ position: 1, _id: 1 }).limit(MAX_LIST),
    Flashcard.countDocuments({ owner: userId, subject: subjectId, orphaned: false }),
  ]);
  return { cards: cards.map((card) => serializeCard(card, { settings, now })), total };
}

// ---------------------------------------------------------------------------
// Queue
// ---------------------------------------------------------------------------

/** Today's due cards of one subject, respecting its daily limits. */
const subjectQueueParts = async (userId, subjectId, settings, { now, tzOffset }) => {
  const { start, end } = dayBounds(now, tzOffset);
  // Shortly before the student's midnight, a card answered "Again" is due after it: the session goes on
  // (learn-ahead window), otherwise the card would vanish from the queue until the date changes.
  const learningEnd = new Date(Math.max(end.getTime(), now.getTime() + LEARN_AHEAD_MS + 1));
  const active = { owner: userId, subject: subjectId, suspended: false, orphaned: false };
  const logScope = { owner: userId, subject: subjectId, reviewedAt: trusted({ $gte: start }) };
  const [newDone, reviewsDone, learning] = await Promise.all([
    FlashcardReview.countDocuments({ ...logScope, kind: 'new' }),
    FlashcardReview.countDocuments({ ...logScope, kind: 'review' }),
    Flashcard.find({ ...active, state: trusted({ $in: LEARNING_STATES }), due: trusted({ $lt: learningEnd }) }).sort({ due: 1, _id: 1 }),
  ]);
  const newLeft = Math.max(0, settings.newPerDay - newDone);
  const reviewLeft = Math.max(0, settings.reviewsPerDay - reviewsDone);
  const [reviews, fresh, reviewDueTotal, newTotal] = await Promise.all([
    reviewLeft
      ? Flashcard.find({ ...active, state: 'review', due: trusted({ $lt: end }) }).sort({ due: 1, _id: 1 }).limit(reviewLeft)
      : [],
    newLeft ? Flashcard.find({ ...active, state: 'new' }).sort({ position: 1, _id: 1 }).limit(newLeft) : [],
    Flashcard.countDocuments({ ...active, state: 'review', due: trusted({ $lt: end }) }),
    Flashcard.countDocuments({ ...active, state: 'new' }),
  ]);
  const nowMs = now.getTime();
  const dueMs = (card) => new Date(card.due).getTime();
  return {
    learningNow: learning.filter((c) => dueMs(c) <= nowMs),
    learningAhead: learning.filter((c) => dueMs(c) > nowMs && dueMs(c) <= nowMs + LEARN_AHEAD_MS),
    learningLater: learning.filter((c) => dueMs(c) > nowMs + LEARN_AHEAD_MS),
    reviews,
    fresh,
    done: { new: newDone, review: reviewsDone },
    limits: { newLeft, reviewLeft },
    // Due beyond today's limits (shown so students understand why cards are waiting).
    overLimit: { new: Math.max(0, newTotal - fresh.length), review: Math.max(0, reviewDueTotal - reviews.length) },
  };
};

const roundRobin = (lists) => {
  const result = [];
  const max = Math.max(0, ...lists.map((l) => l.length));
  for (let i = 0; i < max; i += 1) for (const list of lists) if (i < list.length) result.push(list[i]);
  return result;
};

const assembleQueue = (entries, { now, limit }) => {
  const byDue = (a, b) => new Date(a.card.due) - new Date(b.card.due);
  const tag = (entry, key) => entry.parts[key].map((card) => ({ card, entry }));
  const learningNow = entries.flatMap((e) => tag(e, 'learningNow')).sort(byDue);
  const learningAhead = entries.flatMap((e) => tag(e, 'learningAhead')).sort(byDue);
  const learningLater = entries.flatMap((e) => tag(e, 'learningLater')).sort(byDue);
  const reviews = entries.flatMap((e) => tag(e, 'reviews')).sort(byDue);
  const fresh = roundRobin(entries.map((e) => tag(e, 'fresh')));

  let ordered = [...learningNow, ...interleave(reviews, fresh)];
  // Nothing else left: learning cards due within the learn-ahead window are shown early (like Anki).
  if (!ordered.length) ordered = learningAhead;
  const counts = {
    new: fresh.length,
    learning: learningNow.length + learningAhead.length,
    review: reviews.length,
  };
  counts.total = counts.new + counts.learning + counts.review;
  const shown = new Set(ordered);
  const nextDue = [...learningAhead, ...learningLater].find((item) => !shown.has(item));
  const sum = (key, sub) => entries.reduce((n, e) => n + e.parts[key][sub], 0);
  return {
    cards: ordered.slice(0, limit).map(({ card, entry }) =>
      serializeCard(card, { settings: entry.settings, now, subjectName: entry.subject?.name, withPreview: true }),
    ),
    counts,
    laterToday: learningLater.length,
    nextDueAt: nextDue ? nextDue.card.due : null,
    doneToday: { new: sum('done', 'new'), review: sum('done', 'review') },
    overLimit: { new: sum('overLimit', 'new'), review: sum('overLimit', 'review') },
  };
};

/** The study queue of one subject (subjectId) or of all the user's subjects (subjectId null). */
export async function getQueue(userId, subjectId, { tzOffset = 0, limit = 50 } = {}, { now = new Date() } = {}) {
  let targets;
  if (subjectId) {
    const subject = await getOwnedSubject(userId, subjectId, { name: 1 });
    const deck = await getDeck(userId, subjectId);
    await syncSubjectCards(userId, subjectId, { deck });
    targets = [{ subject: subject.toObject(), deck, settings: plainSettings(deck) }];
  } else {
    targets = await prepareAllSubjects(userId);
  }
  const entries = await Promise.all(
    targets.map(async (target) => ({
      ...target,
      parts: await subjectQueueParts(userId, target.subject._id, target.settings, { now, tzOffset }),
    })),
  );
  return assembleQueue(entries, { now, limit });
}

// ---------------------------------------------------------------------------
// Answering
// ---------------------------------------------------------------------------

const SCHEDULING_FIELDS = ['state', 'step', 'ease', 'intervalDays', 'repetitions', 'reviewCount', 'lapses', 'due', 'lastReviewedAt', 'leech', 'suspended'];

/** Grades a card (rating 1..4); the server computes the next state. 409 if it changed meanwhile. */
export async function answerFlashcard(
  userId,
  cardId,
  { rating, durationMs = 0 },
  { now = new Date(), random = Math.random } = {},
) {
  const card = await Flashcard.findOne({ _id: cardId, owner: userId, orphaned: false });
  if (!card) throw cardNotFound();
  if (card.suspended) throw ApiError.conflict('This card is suspended. Unsuspend it to study it.', 'CARD_SUSPENDED');
  const deck = await getDeck(userId, card.subject);
  const settings = plainSettings(deck);
  const { card: next, log } = answerCard(card.toObject(), rating, { now, random, settings });

  const $set = Object.fromEntries(SCHEDULING_FIELDS.map((key) => [key, next[key]]));
  // Optimistic concurrency: a double submit (two tabs, double click) must not count twice.
  const updated = await Flashcard.findOneAndUpdate(
    { _id: card._id, owner: userId, reviewCount: card.reviewCount },
    { $set },
    { returnDocument: 'after' },
  );
  if (!updated) throw ApiError.conflict('This card was just answered somewhere else.', 'CARD_CHANGED');

  await FlashcardReview.create({
    owner: userId,
    subject: card.subject,
    card: card._id,
    topic: card.topic ?? null,
    rating,
    kind: log.kind,
    intervalBefore: log.intervalBefore,
    intervalAfter: log.intervalAfter,
    easeAfter: log.easeAfter,
    durationMs: Math.min(Math.max(0, Math.round(durationMs || 0)), 15 * 60 * 1000),
    reviewedAt: now,
    previous: log.previous,
  });
  return { card: serializeCard(updated, { settings, now }), leech: updated.leech && !card.leech };
}

/** Reverts the latest answer of a card (within an hour, and only if nothing changed since). */
export async function undoAnswer(userId, cardId, { now = new Date() } = {}) {
  const card = await Flashcard.findOne({ _id: cardId, owner: userId });
  if (!card) throw cardNotFound();
  const last = await FlashcardReview.findOne({ owner: userId, card: card._id }).sort({ reviewedAt: -1, _id: -1 });
  const previous = last?.previous;
  if (
    !last ||
    !previous ||
    now.getTime() - last.reviewedAt.getTime() > UNDO_WINDOW_MS ||
    (previous.reviewCount ?? 0) + 1 !== card.reviewCount
  ) {
    throw ApiError.conflict('There is no answer to undo for this card.', 'NOTHING_TO_UNDO');
  }
  const $set = Object.fromEntries(SCHEDULING_FIELDS.map((key) => [key, previous[key] ?? null]));
  $set.suspended = Boolean(previous.suspended);
  $set.leech = Boolean(previous.leech);
  const updated = await Flashcard.findOneAndUpdate({ _id: card._id, reviewCount: card.reviewCount }, { $set }, { returnDocument: 'after' });
  if (!updated) throw ApiError.conflict('There is no answer to undo for this card.', 'NOTHING_TO_UNDO');
  await FlashcardReview.deleteOne({ _id: last._id });
  const deck = await getDeck(userId, card.subject);
  const settings = plainSettings(deck);
  return { card: serializeCard(updated, { settings, now, withPreview: true }) };
}

// ---------------------------------------------------------------------------
// Custom cards, editing, suspending
// ---------------------------------------------------------------------------

const resolveTopic = async (userId, subjectId, topicId) => {
  if (!topicId) return { topic: null, topicTitle: '', order: null };
  const topic = await Topic.findOne({ _id: topicId, owner: userId, subject: subjectId }).select({ title: 1, order: 1 }).lean();
  if (!topic) {
    throw ApiError.badRequest('topicId: Topic not found in this subject', [
      { location: 'body', path: 'topicId', message: 'Topic not found in this subject', code: 'custom' },
    ]);
  }
  return { topic: topic._id, topicTitle: topic.title, order: topic.order };
};

export async function createCustomCard(userId, subjectId, { front, back, topicId }) {
  const [card] = await createCustomCardsBatch(userId, subjectId, [{ front, back, topicId }]);
  return card;
}

/** Inserts custom cards for one subject in a single batch (used by shared-set copying and bulk import). */
export async function createCustomCardsBatch(userId, subjectId, items) {
  if (!items.length) return [];
  await assertSubjectOwned(userId, subjectId);
  const existingCustom = await Flashcard.countDocuments({ owner: userId, subject: subjectId, 'source.kind': 'custom' });
  if (existingCustom + items.length > MAX_CUSTOM_CARDS_PER_SUBJECT) {
    const left = Math.max(0, MAX_CUSTOM_CARDS_PER_SUBJECT - existingCustom);
    throw ApiError.conflict(
      `A subject can hold up to ${MAX_CUSTOM_CARDS_PER_SUBJECT} custom flashcards. You can add ${left} more.`,
      'FLASHCARD_LIMIT_REACHED',
    );
  }
  const deck = await getDeck(userId, subjectId);
  const settings = plainSettings(deck);
  const topicIds = [...new Set(items.map((i) => i.topicId).filter(Boolean).map(String))];
  const topics = topicIds.length
    ? await Topic.find({ owner: userId, subject: subjectId, _id: trusted({ $in: topicIds }) }).select({ title: 1, order: 1 }).lean()
    : [];
  const topicById = new Map(topics.map((t) => [String(t._id), t]));
  const docs = items.map(({ front, back, topicId }) => {
    let topic = null;
    let topicTitle = '';
    let order = null;
    if (topicId) {
      const found = topicById.get(String(topicId));
      if (!found) {
        throw ApiError.badRequest('topicId: Topic not found in this subject', [
          { location: 'body', path: 'topicId', message: 'Topic not found in this subject', code: 'custom' },
        ]);
      }
      topic = found._id;
      topicTitle = found.title;
      order = found.order;
    }
    const _id = new mongoose.Types.ObjectId();
    const fresh = newCardState(settings);
    delete fresh.due;
    delete fresh.lastReviewedAt;
    return {
      _id,
      owner: userId,
      subject: subjectId,
      topic,
      topicTitle,
      source: { kind: 'custom', ref: null, key: customKey(_id) },
      front,
      back,
      // After the topic's own terms and questions; cards without a topic come last.
      position: order === null ? 1_000_000_000 : order * 10_000 + 9_000,
      ...fresh,
    };
  });
  const created = await Flashcard.insertMany(docs);
  const now = new Date();
  return created.map((card) => serializeCard(card, { settings, now }));
}

export async function updateCard(userId, cardId, changes) {
  const card = await Flashcard.findOne({ _id: cardId, owner: userId, orphaned: false });
  if (!card) throw cardNotFound();
  const contentChange = ['front', 'back', 'topicId'].some((key) => changes[key] !== undefined);
  if (contentChange && card.source.kind !== 'custom') {
    throw ApiError.conflict(
      'Cards made from your study pack follow your notes and questions. Suspend it, or create your own card instead.',
      'CARD_NOT_EDITABLE',
    );
  }
  const deck = await getDeck(userId, card.subject);
  const settings = plainSettings(deck);
  if (changes.front !== undefined) card.front = changes.front;
  if (changes.back !== undefined) card.back = changes.back;
  if (changes.topicId !== undefined) {
    const { topic, topicTitle, order } = await resolveTopic(userId, card.subject, changes.topicId);
    card.topic = topic;
    card.topicTitle = topicTitle;
    card.position = order === null ? 1_000_000_000 : order * 10_000 + 9_000;
  }
  if (changes.suspended !== undefined) card.suspended = changes.suspended;
  if (changes.reset) {
    const fresh = newCardState(settings);
    for (const key of SCHEDULING_FIELDS) if (key !== 'suspended') card[key] = fresh[key];
  }
  await card.save();
  return serializeCard(card, { settings, now: new Date() });
}

export async function deleteCard(userId, cardId) {
  const card = await Flashcard.findOne({ _id: cardId, owner: userId });
  if (!card) throw cardNotFound();
  if (card.source.kind !== 'custom') {
    throw ApiError.conflict('Only your own cards can be deleted. Suspend this card to stop seeing it.', 'CARD_NOT_EDITABLE');
  }
  await Promise.all([Flashcard.deleteOne({ _id: card._id }), FlashcardReview.deleteMany({ owner: userId, card: card._id })]);
}

// ---------------------------------------------------------------------------
// Statistics
// ---------------------------------------------------------------------------

const dayIndex = (date, start) => Math.floor((new Date(date).getTime() - start.getTime()) / DAY_MS);

/** Counts, today's work, retention over the last 30 days, a 7-day forecast and the study streak. */
export async function getStats(userId, subjectId, { tzOffset = 0 } = {}, { now = new Date() } = {}) {
  const subject = await getOwnedSubject(userId, subjectId, { name: 1 });
  const deck = await getDeck(userId, subjectId);
  await syncSubjectCards(userId, subjectId, { deck });
  const settings = plainSettings(deck);
  const { start } = dayBounds(now, tzOffset);
  const since = new Date(start.getTime() - 365 * DAY_MS);
  const [cards, logs, parts] = await Promise.all([
    Flashcard.find({ owner: userId, subject: subjectId, orphaned: false })
      .select({ state: 1, intervalDays: 1, suspended: 1, leech: 1, due: 1, 'source.kind': 1 })
      .lean(),
    FlashcardReview.find({ owner: userId, subject: subjectId, reviewedAt: trusted({ $gte: since }) })
      .select({ rating: 1, kind: 1, reviewedAt: 1, durationMs: 1 })
      .lean(),
    subjectQueueParts(userId, subjectId, settings, { now, tzOffset }),
  ]);

  const counts = { total: cards.length, new: 0, learning: 0, young: 0, mature: 0, suspended: 0, leeches: 0 };
  const byKind = { term: 0, question: 0, custom: 0 };
  const forecast = Array.from({ length: 7 }, (_, i) => ({ date: new Date(start.getTime() + i * DAY_MS), count: 0 }));
  for (const card of cards) {
    byKind[card.source.kind] += 1;
    if (card.leech) counts.leeches += 1;
    if (card.suspended) {
      counts.suspended += 1;
      continue;
    }
    counts[cardBucket(card)] += 1;
    if (card.state !== 'new' && card.due) {
      const i = Math.max(0, dayIndex(card.due, start));
      if (i < forecast.length) forecast[i].count += 1;
    }
  }

  const windowStart = start.getTime() - (RETENTION_WINDOW_DAYS - 1) * DAY_MS;
  const recentReviews = logs.filter((l) => l.kind === 'review' && new Date(l.reviewedAt).getTime() >= windowStart);
  const passed = recentReviews.filter((l) => l.rating > 1).length;
  const todayLogs = logs.filter((l) => new Date(l.reviewedAt) >= start);
  const days = new Set(logs.map((l) => dayIndex(l.reviewedAt, start)));
  let streak = 0;
  // Today counts once studied; an unstudied today does not break yesterday's streak.
  for (let d = days.has(0) ? 0 : -1; days.has(d); d -= 1) streak += 1;

  return {
    subject: { id: String(subject._id), name: subject.name },
    counts,
    byKind,
    due: {
      new: parts.fresh.length,
      learning: parts.learningNow.length + parts.learningAhead.length + parts.learningLater.length,
      review: parts.reviews.length,
    },
    overLimit: parts.overLimit,
    today: {
      reviewed: todayLogs.length,
      again: todayLogs.filter((l) => l.rating === 1).length,
      newStudied: parts.done.new,
      timeMs: todayLogs.reduce((sum, l) => sum + (l.durationMs || 0), 0),
    },
    retention: {
      days: RETENTION_WINDOW_DAYS,
      reviews: recentReviews.length,
      rate: recentReviews.length ? Math.round((passed / recentReviews.length) * 1000) / 1000 : null,
    },
    forecast,
    streak,
    settings: publicSettings(settings),
  };
}

/** Due counts of every subject (for the dashboard). */
export async function getOverview(userId, { tzOffset = 0 } = {}, { now = new Date() } = {}) {
  const targets = await prepareAllSubjects(userId);
  const subjects = await Promise.all(
    targets.map(async (target) => {
      const parts = await subjectQueueParts(userId, target.subject._id, target.settings, { now, tzOffset });
      const due = {
        new: parts.fresh.length,
        learning: parts.learningNow.length + parts.learningAhead.length,
        review: parts.reviews.length,
      };
      due.total = due.new + due.learning + due.review;
      return { subjectId: String(target.subject._id), name: target.subject.name, due };
    }),
  );
  const totals = subjects.reduce(
    (acc, s) => ({ new: acc.new + s.due.new, learning: acc.learning + s.due.learning, review: acc.review + s.due.review }),
    { new: 0, learning: 0, review: 0 },
  );
  totals.total = totals.new + totals.learning + totals.review;
  const cardCount = await Flashcard.countDocuments({ owner: userId, orphaned: false });
  return { subjects, totals, cardCount };
}

// ---------------------------------------------------------------------------
// Export
// ---------------------------------------------------------------------------

/**
 * Anki (tab-separated, HTML fields) or CSV export of one subject (subjectId) or all subjects (null).
 * @returns {Promise<{ filename: string, contentType: string, body: string, count: number }>}
 */
export async function exportCards(userId, subjectId, { format = 'anki', includeSuspended = true, language } = {}) {
  let subjects;
  if (subjectId) {
    const subject = await getOwnedSubject(userId, subjectId, { name: 1 });
    await syncSubjectCards(userId, subjectId);
    subjects = [subject.toObject()];
  } else {
    subjects = (await prepareAllSubjects(userId)).map((t) => t.subject);
  }
  const names = new Map(subjects.map((s) => [String(s._id), s.name]));
  const filter = { owner: userId, orphaned: false, subject: trusted({ $in: subjects.map((s) => oid(s._id)) }) };
  if (!includeSuspended) filter.suspended = false;
  const cards = (await Flashcard.find(filter).sort({ position: 1, _id: 1 }).lean())
    .map((card) => ({ ...card, back: translateFixed('back', card.back, language), subjectName: names.get(String(card.subject)) ?? '' }))
    .sort((a, b) => a.subjectName.localeCompare(b.subjectName) || a.position - b.position);

  const stem = subjectId ? fileStem(subjects[0].name) : 'all-subjects';
  if (format === 'csv') {
    return { filename: `${stem}-flashcards.csv`, contentType: 'text/csv; charset=utf-8', body: toCsvText(cards), count: cards.length };
  }
  const body = subjectId
    ? toAnkiText(cards, { deckName: 'PrepMate', subjectName: subjects[0].name })
    : toAnkiText(cards, { deckName: 'PrepMate', deckColumn: true });
  return { filename: `${stem}-anki.txt`, contentType: 'text/plain; charset=utf-8', body, count: cards.length };
}
