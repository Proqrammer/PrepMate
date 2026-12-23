/**
 * Pure helpers of feature #5 (notes editing): item identity, derived own/hidden lists, topic
 * matching by title and the "Keep my edits" merge used when a study pack is regenerated.
 * No database access here (unit-tested in tests/unit/notesMerge.test.js).
 */
import { contentStems, dedupeKey } from '../local/text.js';

export const TEXT_FIELDS = ['title', 'summary', 'explanation'];
export const LIST_FIELDS = ['keyPoints', 'keyTerms', 'examples'];

export const itemKey = (text) => dedupeKey(text);
export const termKey = (term) => dedupeKey(term?.term ?? term);
const defKey = (term) => dedupeKey(term?.definition ?? '');

const uniqueBy = (items, keyOf) => {
  const seen = new Set();
  return items.filter((item) => {
    const key = keyOf(item);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

const plain = (value) => (value && typeof value.toObject === 'function' ? value.toObject() : value);
const termsOf = (list) => (list ?? []).map((t) => ({ term: t.term, definition: t.definition }));

/** Generated items of a topic: what is shown minus the student's own items, plus hidden items. */
export const generatedItems = (topic) => {
  const own = plain(topic.own) ?? {};
  const hidden = plain(topic.hidden) ?? {};
  const ownPoints = new Set((own.keyPoints ?? []).map(itemKey));
  const ownTerms = new Set((own.keyTerms ?? []).map(termKey));
  const ownExamples = new Set((own.examples ?? []).map(itemKey));
  return {
    keyPoints: uniqueBy([...(topic.keyPoints ?? []).filter((p) => !ownPoints.has(itemKey(p))), ...(hidden.keyPoints ?? [])], itemKey),
    keyTerms: uniqueBy(
      [...termsOf(topic.keyTerms).filter((t) => !ownTerms.has(termKey(t))), ...termsOf(hidden.keyTerms)],
      termKey,
    ),
    examples: uniqueBy([...(topic.examples ?? []).filter((e) => !ownExamples.has(itemKey(e))), ...(hidden.examples ?? [])], itemKey),
  };
};

/**
 * Given the lists the student wants to see, derives which items are their own (not generated)
 * and which generated items are hidden (removed from view, restorable).
 * @returns {{ keyPoints, keyTerms, examples, own: { keyPoints, keyTerms, examples }, hidden: { keyPoints, keyTerms, examples } }}
 */
export const deriveLists = (generated, visible) => {
  const keyPoints = uniqueBy(visible.keyPoints ?? [], itemKey);
  const keyTerms = uniqueBy(termsOf(visible.keyTerms), termKey);
  const examples = uniqueBy(visible.examples ?? [], itemKey);

  const genPoints = new Set(generated.keyPoints.map(itemKey));
  const genTerms = new Map(generated.keyTerms.map((t) => [termKey(t), t]));
  const genExamples = new Set(generated.examples.map(itemKey));

  const visiblePoints = new Set(keyPoints.map(itemKey));
  const visibleTermKeys = new Set(keyTerms.map(termKey));
  const visibleExamples = new Set(examples.map(itemKey));

  return {
    keyPoints,
    keyTerms,
    examples,
    own: {
      keyPoints: keyPoints.filter((p) => !genPoints.has(itemKey(p))),
      // A generated term whose definition the student rewrote counts as their own.
      keyTerms: keyTerms
        .filter((t) => {
          const gen = genTerms.get(termKey(t));
          return !gen || defKey(gen) !== defKey(t);
        })
        .map((t) => t.term),
      examples: examples.filter((e) => !genExamples.has(itemKey(e))),
    },
    hidden: {
      keyPoints: generated.keyPoints.filter((p) => !visiblePoints.has(itemKey(p))),
      keyTerms: generated.keyTerms.filter((t) => !visibleTermKeys.has(termKey(t))),
      examples: generated.examples.filter((e) => !visibleExamples.has(itemKey(e))),
    },
  };
};

/** editedFields from a topic's state (text fields differing from `original`, non-empty own/hidden). */
export const computeEditedFields = (topic) => {
  const fields = [];
  const original = plain(topic.original) ?? {};
  for (const field of TEXT_FIELDS) {
    if (typeof original[field] === 'string' && original[field] !== topic[field]) fields.push(field);
  }
  const own = plain(topic.own) ?? {};
  const hidden = plain(topic.hidden) ?? {};
  if (own.keyPoints?.length || hidden.keyPoints?.length) fields.push('keyPoints');
  if (own.keyTerms?.length || hidden.keyTerms?.length) fields.push('keyTerms');
  if (own.examples?.length || hidden.examples?.length) fields.push('examples');
  return fields;
};

// ---------------------------------------------------------------------------
// Matching topics by title
// ---------------------------------------------------------------------------

const stemSet = (text) => new Set(contentStems(text));

/** Similarity of two titles in [0, 1] (1 = same words; Dice coefficient on content-word stems). */
export const titleSimilarity = (a, b) => {
  if (!a || !b) return 0;
  if (dedupeKey(a) === dedupeKey(b)) return 1;
  const x = stemSet(a);
  const y = stemSet(b);
  if (!x.size || !y.size) return 0;
  let common = 0;
  for (const s of x) if (y.has(s)) common += 1;
  return (2 * common) / (x.size + y.size);
};

const termOverlap = (a, b) => {
  const x = new Set((a.keyTerms ?? []).map(termKey));
  const y = new Set((b.keyTerms ?? []).map(termKey));
  if (!x.size || !y.size) return 0;
  let common = 0;
  for (const k of x) if (y.has(k)) common += 1;
  return common / (x.size + y.size - common);
};

export const MATCH_THRESHOLD = 0.5;

/** Score of an old topic against a new one: title (current or generated) first, key terms help. */
export const topicMatchScore = (oldTopic, newTopic) => {
  const title = Math.max(
    titleSimilarity(oldTopic.title, newTopic.title),
    titleSimilarity(plain(oldTopic.original)?.title, newTopic.title),
  );
  if (title >= MATCH_THRESHOLD) return title;
  const terms = termOverlap(generatedItems(oldTopic), newTopic);
  return title >= 0.2 && terms >= 0.4 ? Math.max(title, 0.8 * terms + 0.1) : title;
};

/**
 * One-to-one matching (greedy, best scores first).
 * @returns {Map<number, number>} new index → old index
 */
export const matchTopics = (oldTopics, newTopics, threshold = MATCH_THRESHOLD) => {
  const pairs = [];
  oldTopics.forEach((o, oi) =>
    newTopics.forEach((n, ni) => {
      const score = topicMatchScore(o, n);
      if (score >= threshold) pairs.push({ oi, ni, score });
    }),
  );
  pairs.sort((a, b) => b.score - a.score || a.oi - b.oi || a.ni - b.ni);
  const usedOld = new Set();
  const result = new Map();
  for (const { oi, ni } of pairs) {
    if (usedOld.has(oi) || result.has(ni)) continue;
    usedOld.add(oi);
    result.set(ni, oi);
  }
  return result;
};

/** Best topic for a title (re-linking personal notes); null below the threshold. */
export const bestTopicForTitle = (title, topics, threshold = MATCH_THRESHOLD) => {
  let best = null;
  let bestScore = threshold;
  for (const topic of topics) {
    const score = Math.max(titleSimilarity(title, topic.title), titleSimilarity(title, plain(topic.original)?.title));
    if (score >= bestScore && (!best || score > bestScore)) {
      best = topic;
      bestScore = score;
    }
  }
  return best;
};

// ---------------------------------------------------------------------------
// Regeneration ("Keep my edits")
// ---------------------------------------------------------------------------

/** Applies the student's edits of `oldTopic` on top of freshly generated content `fresh`. */
export const applyEdits = (oldTopic, fresh) => {
  const edited = new Set(oldTopic.editedFields ?? []);
  const own = plain(oldTopic.own) ?? {};
  const hidden = plain(oldTopic.hidden) ?? {};
  const result = {
    title: fresh.title,
    summary: fresh.summary ?? '',
    explanation: fresh.explanation ?? '',
  };
  const original = {};
  for (const field of TEXT_FIELDS) {
    if (edited.has(field)) {
      result[field] = oldTopic[field];
      original[field] = fresh[field] ?? '';
    }
  }

  const hiddenPoints = new Set((hidden.keyPoints ?? []).map(itemKey));
  const hiddenTerms = new Set(termsOf(hidden.keyTerms).map(termKey));
  const hiddenExamples = new Set((hidden.examples ?? []).map(itemKey));
  const ownPointKeys = new Set((own.keyPoints ?? []).map(itemKey));
  const ownTermKeys = new Set((own.keyTerms ?? []).map(termKey));
  const ownExampleKeys = new Set((own.examples ?? []).map(itemKey));
  const ownPoints = (oldTopic.keyPoints ?? []).filter((p) => ownPointKeys.has(itemKey(p)));
  const ownTerms = termsOf(oldTopic.keyTerms).filter((t) => ownTermKeys.has(termKey(t)));
  const ownExamples = (oldTopic.examples ?? []).filter((e) => ownExampleKeys.has(itemKey(e)));

  const freshPoints = fresh.keyPoints ?? [];
  const freshTerms = termsOf(fresh.keyTerms);
  const freshExamples = fresh.examples ?? [];

  result.keyPoints = uniqueBy([...freshPoints.filter((p) => !hiddenPoints.has(itemKey(p))), ...ownPoints], itemKey);
  result.keyTerms = uniqueBy(
    [...freshTerms.filter((t) => !hiddenTerms.has(termKey(t)) && !ownTermKeys.has(termKey(t))), ...ownTerms],
    termKey,
  );
  result.examples = uniqueBy([...freshExamples.filter((e) => !hiddenExamples.has(itemKey(e))), ...ownExamples], itemKey);
  result.hidden = {
    keyPoints: freshPoints.filter((p) => hiddenPoints.has(itemKey(p))),
    keyTerms: freshTerms.filter((t) => hiddenTerms.has(termKey(t)) && !ownTermKeys.has(termKey(t))),
    examples: freshExamples.filter((e) => hiddenExamples.has(itemKey(e))),
  };
  result.own = { keyPoints: ownPoints, keyTerms: ownTerms.map((t) => t.term), examples: ownExamples };
  result.original = Object.keys(original).length ? original : undefined;
  result.editedFields = computeEditedFields({ ...result });
  result.editedByUser = result.editedFields.length > 0;
  return result;
};

const CONTENT_KEYS = ['title', 'summary', 'explanation', 'keyPoints', 'keyTerms', 'examples', 'isSupplementary', 'missingInfo', 'sourceMaterials', 'sources'];

/**
 * Plans how freshly generated topics replace the existing ones while keeping the student's work.
 *
 * - A new topic that matches (by title, see matchTopics) an old topic the student edited or annotated
 *   (personal note / highlights) takes over the OLD topic's id (links and notes stay attached) and
 *   gets the student's edits re-applied (applyEdits). Matches of untouched topics are inserted as
 *   new topics, exactly as before this feature (other features re-link by title).
 * - An old topic without a match is kept unchanged (`keptFromPrevious`) when the student edited it
 *   or wrote personal notes / highlights for it; otherwise it is dropped as before.
 * - Order: generated order; if the student had reordered topics, their order wins for matched and
 *   kept topics and new topics follow the topic generated before them.
 *
 * @param {{ existingTopics: object[], newTopics: object[], topicsWithNotes?: Set<string> }} input
 *   newTopics: generated docs (with `_id`, `order`, content); existingTopics: lean Topic docs.
 * @returns {{ inserts: object[], updates: Array<{ _id, set: object }>, keptIds: any[], idMap: Map<string, any>,
 *   finalTopics: object[] }}  idMap: generated id (string) → id to use (old id when reused)
 */
export const planTopicMerge = ({ existingTopics, newTopics, topicsWithNotes = new Set() }) => {
  const matches = matchTopics(existingTopics, newTopics);
  const matchedOld = new Set(matches.values());
  const reordered = existingTopics.some((t) => t.orderedByUser);
  const oldRank = new Map(existingTopics.map((t, i) => [String(t._id), i]));

  const idMap = new Map();
  const entries = [];
  newTopics.forEach((fresh, ni) => {
    const oi = matches.get(ni);
    if (oi === undefined) {
      entries.push({ kind: 'insert', doc: fresh, generatedIndex: ni });
      idMap.set(String(fresh._id), fresh._id);
      return;
    }
    const old = existingTopics[oi];
    if (!old.editedByUser && !topicsWithNotes.has(String(old._id))) {
      entries.push({ kind: 'insert', doc: fresh, generatedIndex: ni, rank: oldRank.get(String(old._id)) });
      idMap.set(String(fresh._id), fresh._id);
      return;
    }
    idMap.set(String(fresh._id), old._id);
    const freshContent = Object.fromEntries(CONTENT_KEYS.map((k) => [k, fresh[k]]));
    const merged = { ...freshContent, ...applyEdits(old, fresh) };
    entries.push({ kind: 'update', old, merged, generatedIndex: ni, rank: oldRank.get(String(old._id)) });
  });

  const kept = existingTopics.filter(
    (t, i) => !matchedOld.has(i) && (t.editedByUser || topicsWithNotes.has(String(t._id))),
  );

  // --- order keys ------------------------------------------------------------
  const keyed = [];
  if (reordered) {
    let lastKey = -1;
    for (const entry of entries) {
      // Matched topics keep the student's order; new ones follow their generated predecessor.
      if (entry.rank !== undefined) lastKey = entry.rank;
      else lastKey += 0.001;
      keyed.push({ entry, key: lastKey });
    }
    for (const t of kept) keyed.push({ entry: { kind: 'kept', old: t }, key: oldRank.get(String(t._id)) });
  } else {
    entries.forEach((entry, i) => keyed.push({ entry, key: i }));
    // A kept topic goes right after the (matched) topic that preceded it in the old order.
    const keyOfOld = new Map();
    entries.forEach((e, i) => {
      if (e.rank !== undefined) keyOfOld.set(String(existingTopics[e.rank]._id), i);
    });
    for (const t of kept) {
      let key = -0.5;
      for (let r = oldRank.get(String(t._id)) - 1; r >= 0; r -= 1) {
        const prev = keyOfOld.get(String(existingTopics[r]._id));
        if (prev !== undefined) {
          key = prev + 0.5;
          break;
        }
      }
      keyed.push({ entry: { kind: 'kept', old: t }, key: key + oldRank.get(String(t._id)) * 1e-6 });
    }
  }
  keyed.sort((a, b) => a.key - b.key);

  const inserts = [];
  const updates = [];
  const keptIds = [];
  const finalTopics = [];
  keyed.forEach(({ entry }, order) => {
    if (entry.kind === 'insert') {
      const doc = { ...entry.doc, order, orderedByUser: reordered };
      inserts.push(doc);
      finalTopics.push(doc);
    } else if (entry.kind === 'update') {
      const set = { ...entry.merged, order, orderedByUser: reordered, keptFromPrevious: false };
      updates.push({ _id: entry.old._id, set });
      finalTopics.push({ ...entry.old, ...set, _id: entry.old._id });
    } else {
      updates.push({ _id: entry.old._id, set: { order, keptFromPrevious: true } });
      keptIds.push(entry.old._id);
      finalTopics.push({ ...entry.old, order, keptFromPrevious: true });
    }
  });
  return { inserts, updates, keptIds, idMap, finalTopics };
};
