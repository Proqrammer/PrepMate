/**
 * Notes editing (feature #5): edit topics, reorder them, personal notes and highlights.
 * Every topic edit saves the Topic document, so `updatedAt` changes and the lazy re-syncs of
 * flashcards and exam-question matching pick the edit up.
 */
import mongoose from 'mongoose';
import { Question, Topic, TopicNote } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { bestTopicForTitle, computeEditedFields, deriveLists, generatedItems, TEXT_FIELDS } from './notes/merge.js';
import { fileStem } from './flashcards/export.js';
import { buildSubjectMarkdown } from './notes/exportMarkdown.js';
import { assertSubjectOwned, getOwnedSubject } from './subject.service.js';

export const MAX_HIGHLIGHTS_PER_TOPIC = 300;

const topicNotFound = () => ApiError.notFound('Topic not found');

const loadTopic = async (userId, topicId) => {
  const topic = await Topic.findOne({ _id: topicId, owner: userId });
  if (!topic) throw topicNotFound();
  return topic;
};

/**
 * Applies a student's edit. Text fields remember their generated value in `original`; lists are
 * the full visible lists, from which own and hidden items are derived (see deriveLists).
 * @throws 404, 409 TOPIC_CHANGED (baseUpdatedAt is older than the stored topic)
 */
export async function updateTopic(userId, topicId, changes) {
  const topic = await loadTopic(userId, topicId);
  if (changes.baseUpdatedAt && new Date(changes.baseUpdatedAt).getTime() !== topic.updatedAt.getTime()) {
    throw ApiError.conflict('This topic was changed in the meantime (another tab or a new generation). Reload it and try again.', 'TOPIC_CHANGED');
  }

  const original = { ...(topic.original?.toObject?.() ?? topic.original ?? {}) };
  for (const field of TEXT_FIELDS) {
    if (changes[field] === undefined || changes[field] === topic[field]) continue;
    if (typeof original[field] !== 'string') original[field] = topic[field] ?? '';
    topic[field] = changes[field];
    // Edited back to the generated text: no longer an edit.
    if (original[field] === changes[field]) delete original[field];
  }
  for (const field of changes.reset ?? []) {
    if (typeof original[field] === 'string') {
      topic[field] = original[field];
      delete original[field];
    }
  }

  if (changes.keyPoints || changes.keyTerms || changes.examples) {
    const generated = generatedItems(topic);
    const derived = deriveLists(generated, {
      keyPoints: changes.keyPoints ?? topic.keyPoints,
      keyTerms: changes.keyTerms ?? topic.keyTerms,
      examples: changes.examples ?? topic.examples,
    });
    topic.keyPoints = derived.keyPoints;
    topic.keyTerms = derived.keyTerms;
    topic.examples = derived.examples;
    topic.own = derived.own;
    topic.hidden = derived.hidden;
  }

  topic.original = Object.keys(original).length ? original : undefined;
  topic.editedFields = computeEditedFields(topic);
  topic.editedByUser = topic.editedFields.length > 0;
  // Even a no-op save bumps updatedAt (the client treats a PATCH as "saved").
  topic.markModified('editedFields');
  await topic.save();

  if (changes.title !== undefined || changes.reset?.includes('title')) {
    await TopicNote.updateMany({ owner: userId, topic: topic._id }, { $set: titlesOf(topic) });
  }
  return topic;
}

/** Puts the subject's topics in the given order (must list every topic exactly once). */
export async function reorderTopics(userId, subjectId, topicIds) {
  await assertSubjectOwned(userId, subjectId);
  const topics = await Topic.find({ owner: userId, subject: subjectId }).select({ _id: 1, order: 1 }).lean();
  const known = new Set(topics.map((t) => String(t._id)));
  const unique = new Set(topicIds);
  if (unique.size !== topicIds.length || unique.size !== known.size || topicIds.some((id) => !known.has(id))) {
    throw ApiError.conflict('The topic list changed (for example after a new generation). Reload and try again.', 'TOPICS_CHANGED');
  }
  const now = new Date();
  await Topic.bulkWrite(
    topicIds.map((id, order) => ({
      updateOne: {
        filter: { _id: id, owner: userId, subject: subjectId },
        update: { $set: { order, orderedByUser: true, updatedAt: now } },
        timestamps: false,
      },
    })),
  );
  return Topic.find({ owner: userId, subject: subjectId }).sort({ order: 1 });
}

// ---------------------------------------------------------------------------
// Personal notes and highlights
// ---------------------------------------------------------------------------

export async function listTopicNotes(userId, subjectId) {
  await assertSubjectOwned(userId, subjectId);
  return TopicNote.find({ owner: userId, subject: subjectId }).sort({ createdAt: 1, _id: 1 });
}

/** Titles stored on a note for re-linking after regeneration. */
const titlesOf = (topic) => ({ topicTitle: topic.title, generatedTitle: topic.original?.title || topic.title });

const findNote = (userId, topic) => TopicNote.findOne({ owner: userId, subject: topic.subject, topic: topic._id });

const ensureNote = async (userId, topic) => {
  const existing = await findNote(userId, topic);
  if (existing) return existing;
  return new TopicNote({ owner: userId, subject: topic.subject, topic: topic._id, ...titlesOf(topic) });
};

const topicNoteLocks = new Map();
const withTopicNoteLock = async (userId, topicId, task) => {
  const key = `${userId}:${topicId}`;
  const prev = topicNoteLocks.get(key) ?? Promise.resolve();
  const next = prev.catch(() => {}).then(task);
  topicNoteLocks.set(key, next);
  try {
    return await next;
  } finally {
    if (topicNoteLocks.get(key) === next) topicNoteLocks.delete(key);
  }
};

const isEmptyNote = (note) => !note.body.trim() && !note.highlights.length;

/** Saves the Markdown note of a topic (an empty note without highlights is deleted). */
export const saveTopicNote = (userId, topicId, body) =>
  withTopicNoteLock(userId, topicId, async () => {
    const topic = await loadTopic(userId, topicId);
    const note = await ensureNote(userId, topic);
    note.body = body;
    note.set(titlesOf(topic));
    if (isEmptyNote(note)) {
      if (!note.isNew) await note.deleteOne();
      return null;
    }
    await note.save();
    return note;
  });

export const addHighlight = (userId, topicId, { exact, prefix, suffix, color }) =>
  withTopicNoteLock(userId, topicId, async () => {
    const topic = await loadTopic(userId, topicId);
    const note = await ensureNote(userId, topic);
    if (note.highlights.length >= MAX_HIGHLIGHTS_PER_TOPIC) {
      throw ApiError.conflict(`A topic can have up to ${MAX_HIGHLIGHTS_PER_TOPIC} highlights.`, 'HIGHLIGHT_LIMIT');
    }
    note.highlights.push({ exact, prefix, suffix, color });
    note.set(titlesOf(topic));
    await note.save();
    return { note, highlight: note.highlights[note.highlights.length - 1] };
  });

const loadHighlight = async (userId, topicId, highlightId) => {
  const topic = await loadTopic(userId, topicId);
  const note = await findNote(userId, topic);
  const highlight = note?.highlights.id(highlightId);
  if (!highlight) throw ApiError.notFound('Highlight not found');
  return { note, highlight };
};

export const updateHighlight = (userId, topicId, highlightId, { color }) =>
  withTopicNoteLock(userId, topicId, async () => {
    const { note, highlight } = await loadHighlight(userId, topicId, highlightId);
    highlight.color = color;
    await note.save();
    return note;
  });

export const removeHighlight = (userId, topicId, highlightId) =>
  withTopicNoteLock(userId, topicId, async () => {
    const { note, highlight } = await loadHighlight(userId, topicId, highlightId);
    highlight.deleteOne();
    if (isEmptyNote(note)) {
      await note.deleteOne();
      return null;
    }
    await note.save();
    return note;
  });

/** Deletes a personal note (e.g. one kept from an earlier version that matches no topic). */
export async function deleteTopicNote(userId, noteId) {
  const { deletedCount } = await TopicNote.deleteOne({ _id: noteId, owner: userId });
  if (!deletedCount) throw ApiError.notFound('Note not found');
}

/** Subjects' topic ids that have a personal note with text or highlights (kept by regeneration). */
export async function topicIdsWithNotes(ownerId, subjectId) {
  const notes = await TopicNote.find({ owner: ownerId, subject: subjectId, topic: mongoose.trusted({ $ne: null }) })
    .select({ topic: 1, body: 1, highlights: 1 })
    .lean();
  return new Set(notes.filter((n) => n.body?.trim() || n.highlights?.length).map((n) => String(n.topic)));
}

/**
 * After a regeneration: notes whose topic no longer exists are re-linked to the topic with the
 * most similar title (merged into its note if it already has one), else kept with `topic: null`.
 * Titles of linked notes are refreshed.
 */
export async function relinkTopicNotes(ownerId, subjectId) {
  const [topics, notes] = await Promise.all([
    Topic.find({ owner: ownerId, subject: subjectId }).select({ _id: 1, title: 1, original: 1 }).lean(),
    TopicNote.find({ owner: ownerId, subject: subjectId }),
  ]);
  const byId = new Map(topics.map((t) => [String(t._id), t]));
  const noteByTopic = new Map(notes.filter((n) => n.topic && byId.has(String(n.topic))).map((n) => [String(n.topic), n]));
  let relinked = 0;
  for (const note of notes) {
    const current = note.topic ? byId.get(String(note.topic)) : null;
    if (current) {
      const titles = titlesOf(current);
      if (note.topicTitle !== titles.topicTitle || note.generatedTitle !== titles.generatedTitle) {
        note.set(titles);
        await note.save();
      }
      continue;
    }
    const target =
      bestTopicForTitle(note.topicTitle, topics) ?? (note.generatedTitle ? bestTopicForTitle(note.generatedTitle, topics) : null);
    if (!target) {
      if (note.topic) {
        note.topic = null;
        await note.save();
      }
      continue;
    }
    const existing = noteByTopic.get(String(target._id));
    if (existing && existing.id !== note.id) {
      existing.body = [existing.body, note.body].filter((b) => b.trim()).join('\n\n---\n\n').slice(0, 20000);
      existing.highlights.push(...note.highlights.map((h) => h.toObject()).slice(0, MAX_HIGHLIGHTS_PER_TOPIC - existing.highlights.length));
      await existing.save();
      await note.deleteOne();
    } else {
      note.topic = target._id;
      note.set(titlesOf(target));
      await note.save();
      noteByTopic.set(String(target._id), note);
    }
    relinked += 1;
  }
  return relinked;
}

// ---------------------------------------------------------------------------
// Markdown export (feature #9a)
// ---------------------------------------------------------------------------

/**
 * Markdown document of a subject's notes (all topics or `topicIds`, in course order).
 * @returns {Promise<{ filename: string, body: string, topicCount: number }>}
 */
export async function exportSubjectMarkdown(userId, subjectId, options) {
  const subject = await getOwnedSubject(userId, subjectId, { name: 1, examDate: 1 });
  const filter = { owner: userId, subject: subjectId };
  if (options.topicIds?.length) filter._id = mongoose.trusted({ $in: options.topicIds });
  const topics = await Topic.find(filter).sort({ order: 1 }).lean();
  const ids = topics.map((t) => t._id);
  const [notes, questions, examQuestions] = await Promise.all([
    options.personal ? TopicNote.find({ owner: userId, subject: subjectId, topic: mongoose.trusted({ $in: ids }) }).lean() : [],
    options.questions
      ? Question.find({ owner: userId, subject: subjectId, topic: mongoose.trusted({ $in: ids }) }).sort({ createdAt: 1, _id: 1 }).lean()
      : [],
    options.examQuestions ? loadExamQuestions(userId, subjectId) : [],
  ]);
  const notesByTopic = new Map(notes.map((n) => [String(n.topic), n]));
  const questionsByTopic = new Map();
  for (const q of questions) {
    const key = String(q.topic);
    if (!questionsByTopic.has(key)) questionsByTopic.set(key, []);
    questionsByTopic.get(key).push(q);
  }
  const body = buildSubjectMarkdown({ subject, topics, notesByTopic, questionsByTopic, examQuestions, options });
  return { filename: `${fileStem(subject.name)}-notes.md`, utf8Name: `${subject.name} - notes.md`, body, topicCount: topics.length };
}

const loadExamQuestions = async (userId, subjectId) => {
  const { listExamQuestions } = await import('./examQuestion.service.js');
  const result = await listExamQuestions(userId, subjectId);
  const list = Array.isArray(result) ? result : result?.examQuestions ?? [];
  return list.map((q) => (typeof q.toObject === 'function' ? q.toObject() : q));
};
