/**
 * Pure helpers of the cheat sheet (R3-3): which items are switched on, which are candidates for
 * the page (best rank first) and how the chosen items are grouped per topic for the layout.
 * No imports with the '@/' alias so node:test can run them.
 */

export const PAGE_OPTIONS = [1, 2];
export const SIZE_OPTIONS = { small: 8.5, normal: 9.5 };
export const ORDER_OPTIONS = ['importance', 'course'];

export const DEFAULT_PREFS = Object.freeze({ pages: 1, size: 'small', order: 'importance', off: [], on: [], offTopics: [] });

/** Normalises stored preferences (unknown values fall back to the defaults). */
export function normalizePrefs(raw) {
  const p = raw && typeof raw === 'object' ? raw : {};
  const list = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string').slice(0, 2000) : []);
  return {
    pages: PAGE_OPTIONS.includes(p.pages) ? p.pages : DEFAULT_PREFS.pages,
    size: p.size in SIZE_OPTIONS ? p.size : DEFAULT_PREFS.size,
    order: ORDER_OPTIONS.includes(p.order) ? p.order : DEFAULT_PREFS.order,
    off: list(p.off),
    on: list(p.on),
    offTopics: list(p.offTopics),
  };
}

/** Low-quality items (defaultOff) start switched off; the student can switch any item on or off. */
export const isItemOn = (item, prefs) => (item.defaultOff ? prefs.on.includes(item.id) : !prefs.off.includes(item.id));

export const isTopicOn = (topic, prefs) => !prefs.offTopics.includes(topic.id);

/** Returns new prefs with the item switched to `on`. */
export function setItem(prefs, item, on) {
  const off = prefs.off.filter((id) => id !== item.id);
  const onList = prefs.on.filter((id) => id !== item.id);
  if (item.defaultOff && on) onList.push(item.id);
  if (!item.defaultOff && !on) off.push(item.id);
  return { ...prefs, off, on: onList };
}

export function setTopic(prefs, topic, on) {
  const offTopics = prefs.offTopics.filter((id) => id !== topic.id);
  if (!on) offTopics.push(topic.id);
  return { ...prefs, offTopics };
}

/** Switched-on items of switched-on topics, best rank first: the first K of them go on the sheet. */
export function candidates(topics, prefs) {
  return topics
    .filter((t) => isTopicOn(t, prefs))
    .flatMap((t) => t.items.filter((item) => isItemOn(item, prefs)))
    .sort((a, b) => a.rank - b.rank);
}

const KIND_GROUP = { term: 'terms', framework: 'frameworks', formula: 'frameworks', list: 'lists', point: 'points' };

/**
 * Topic blocks for the sheet: only items in `includedIds`, topics in importance order (as sent by
 * the server: weak topics first) or course order; inside a topic: frameworks/formulas, key terms,
 * lists, then key points, each by rank.
 */
export function arrange(topics, includedIds, order = 'importance') {
  const ordered = order === 'course' ? [...topics].sort((a, b) => a.order - b.order) : topics;
  const blocks = [];
  for (const topic of ordered) {
    const groups = { frameworks: [], terms: [], lists: [], points: [] };
    for (const item of [...topic.items].sort((a, b) => a.rank - b.rank)) {
      if (includedIds.has(item.id)) groups[KIND_GROUP[item.kind] ?? 'points'].push(item);
    }
    const count = groups.frameworks.length + groups.terms.length + groups.lists.length + groups.points.length;
    if (count) blocks.push({ topic, ...groups, count });
  }
  return blocks;
}

/** After the binary search, this many later (smaller) candidates are tried one by one to fill gaps. */
export const FILL_TRIES = 25;

/**
 * Fitting state machine. Phase "search": binary search for the largest K such that the best K items
 * fit (lo always fits, hi is the largest untested bound). Phase "fill": the items after K are tried
 * one at a time (skipping the K+1st, which did not fit) and kept when they still fit.
 */
export const startFit = (total) =>
  total ? { phase: 'search', lo: 0, hi: total, k: total, extra: [], probe: null, done: false } : { phase: 'done', lo: 0, hi: 0, k: 0, extra: [], probe: null, done: true };

/** Indexes (into the candidate list) to render for the current trial or the final sheet. */
export function trialIndexes(state) {
  const base = Array.from({ length: state.k }, (_, i) => i);
  if (state.phase === 'fill') return [...base, ...state.extra, state.probe];
  return [...base, ...state.extra];
}

const finish = (state) => ({ ...state, phase: 'done', probe: null, done: true });

const nextProbe = (state, from, total) => {
  const limit = Math.min(total, state.k + 1 + FILL_TRIES);
  return from < limit ? { ...state, phase: 'fill', probe: from, done: false } : finish(state);
};

export function nextFitStep(state, fits, total = state.hi) {
  if (state.phase === 'search') {
    const lo = fits ? state.k : state.lo;
    const hi = fits ? state.hi : state.k - 1;
    if (lo >= hi) {
      const settled = { ...state, lo, hi: lo, k: lo };
      return lo < total ? nextProbe(settled, lo + 1, total) : finish(settled);
    }
    return { ...state, lo, hi, k: Math.ceil((lo + hi + 1) / 2), done: false };
  }
  if (state.phase === 'fill') {
    const extra = fits ? [...state.extra, state.probe] : state.extra;
    return nextProbe({ ...state, extra }, state.probe + 1, total);
  }
  return state;
}
