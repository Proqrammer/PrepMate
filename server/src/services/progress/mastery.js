/**
 * Per-topic mastery estimate (pure, no database).
 *
 * Evidence = every graded answer of the student on a topic: mock-exam items (practice and timed
 * exam mode) and self-checks in the Questions tab. Each answer i has a score s_i in 0..10 and a
 * weight
 *     w_i = sourceWeight_i * 0.5 ^ (ageDays_i / HALF_LIFE_DAYS)
 * so an answer from 10 days ago counts half as much as one from today.
 *
 *   mastery    = (sum w_i * s_i/10 + PRIOR_WEIGHT * PRIOR_MASTERY) / (sum w_i + PRIOR_WEIGHT)
 *                (a Bayesian-style shrink towards 50 %: one lucky answer is not "strong")
 *   confidence = 1 - exp(-sum w_i / CONFIDENCE_SCALE)   (0 = no evidence, ~0.63 after 3 fresh answers)
 *
 * Levels: not_started (no answers) · weak (mastery < 0.5) · strong (mastery >= 0.8 and confidence
 * >= 0.5, i.e. at least ~3 consistent recent answers) · developing (everything else).
 */

export const HALF_LIFE_DAYS = 10;
export const PRIOR_WEIGHT = 1;
export const PRIOR_MASTERY = 0.5;
export const CONFIDENCE_SCALE = 3;
export const WEAK_BELOW = 0.5;
export const STRONG_FROM = 0.8;
export const STRONG_MIN_CONFIDENCE = 0.5;

/** How much one answer counts, by where it was given. */
export const SOURCE_WEIGHTS = Object.freeze({
  mock: 1, // graded mock-exam answer (practice mode)
  exam: 1.2, // timed exam mode: no hints, closest to the real exam
  practice: 0.7, // self-check in the Questions tab
  retry: 0.2, // same question again within minutes (answer already seen)
});

export const LEVELS = Object.freeze(['not_started', 'weak', 'developing', 'strong']);
const DAY_MS = 24 * 60 * 60 * 1000;

/** Same normalisation the generation pipeline uses to re-link questions by topic title. */
export const titleKey = (title) =>
  String(title || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

/**
 * Builds a resolver mapping an evidence record ({ topicId, topicTitle }) to a current topic id:
 * the id when the topic still exists, else the current topic with the same title (after the notes
 * were regenerated), else null (dropped).
 */
export function createTopicResolver(topics) {
  const byId = new Set(topics.map((t) => String(t.id ?? t._id)));
  const byTitle = new Map();
  for (const t of topics) {
    const key = titleKey(t.title);
    if (key && !byTitle.has(key)) byTitle.set(key, String(t.id ?? t._id));
  }
  return ({ topicId, topicTitle }) => {
    if (topicId && byId.has(String(topicId))) return String(topicId);
    const key = titleKey(topicTitle);
    return (key && byTitle.get(key)) || null;
  };
}

export const evidenceWeight = (source, at, now) => {
  const base = SOURCE_WEIGHTS[source] ?? SOURCE_WEIGHTS.mock;
  const ageDays = Math.max(0, (now.getTime() - new Date(at).getTime()) / DAY_MS);
  return base * 0.5 ** (ageDays / HALF_LIFE_DAYS);
};

export function levelFor({ answered, mastery, confidence }) {
  if (!answered) return 'not_started';
  if (mastery < WEAK_BELOW) return 'weak';
  if (mastery >= STRONG_FROM && confidence >= STRONG_MIN_CONFIDENCE) return 'strong';
  return 'developing';
}

const round2 = (n) => Math.round(n * 100) / 100;

/**
 * @param {{ topics: Array<{ id|_id, title, order? }>,
 *           evidence: Array<{ topicId?, topicTitle?, score: number, at: Date|string, source: string }>,
 *           now?: Date }} input
 * @returns {{ topics: Array<{ topicId, title, order, level, mastery: number|null, confidence: number,
 *             answered: number, averageScore: number|null, lastPracticedAt: Date|null }>,
 *             summary: { total, notStarted, weak, developing, strong, practised, coverage, averageMastery } }}
 */
export function computeMastery({ topics = [], evidence = [], now = new Date() }) {
  const resolve = createTopicResolver(topics);
  const stats = new Map(
    topics.map((t) => [String(t.id ?? t._id), { weight: 0, weighted: 0, answered: 0, scoreSum: 0, last: null }]),
  );

  for (const record of evidence) {
    const score = Number(record.score);
    if (!Number.isFinite(score) || !record.at) continue;
    const topicId = resolve(record);
    if (!topicId) continue;
    const entry = stats.get(topicId);
    const w = evidenceWeight(record.source, record.at, now);
    entry.weight += w;
    entry.weighted += w * Math.min(10, Math.max(0, score)) / 10;
    entry.answered += 1;
    entry.scoreSum += score;
    const at = new Date(record.at);
    if (!entry.last || at > entry.last) entry.last = at;
  }

  const result = topics.map((t, index) => {
    const id = String(t.id ?? t._id);
    const s = stats.get(id);
    const mastery = s.answered ? (s.weighted + PRIOR_WEIGHT * PRIOR_MASTERY) / (s.weight + PRIOR_WEIGHT) : null;
    const confidence = 1 - Math.exp(-s.weight / CONFIDENCE_SCALE);
    return {
      topicId: id,
      title: t.title,
      order: t.order ?? index,
      level: levelFor({ answered: s.answered, mastery, confidence }),
      mastery: mastery === null ? null : round2(mastery),
      confidence: round2(confidence),
      answered: s.answered,
      averageScore: s.answered ? Math.round((s.scoreSum / s.answered) * 10) / 10 : null,
      lastPracticedAt: s.last,
    };
  });

  const count = (level) => result.filter((t) => t.level === level).length;
  const practised = result.filter((t) => t.answered > 0);
  return {
    topics: result,
    summary: {
      total: result.length,
      notStarted: count('not_started'),
      weak: count('weak'),
      developing: count('developing'),
      strong: count('strong'),
      practised: practised.length,
      coverage: result.length ? round2(practised.length / result.length) : 0,
      averageMastery: practised.length ? round2(practised.reduce((sum, t) => sum + t.mastery, 0) / practised.length) : null,
    },
  };
}

const LEVEL_RANK = { weak: 0, not_started: 1, developing: 2, strong: 3 };

/** Weakest first: weak (lowest mastery), never practised (course order), developing, strong. */
export function sortWeakestFirst(masteryTopics) {
  return [...masteryTopics].sort(
    (a, b) =>
      LEVEL_RANK[a.level] - LEVEL_RANK[b.level] ||
      (a.mastery ?? 0) - (b.mastery ?? 0) ||
      (a.order ?? 0) - (b.order ?? 0),
  );
}
