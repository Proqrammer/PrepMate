/**
 * Spaced-repetition scheduler: SM-2 as used by Anki (v2/v3 "SM-2" scheduler), pure and deterministic.
 *
 * Card states: new → learning (short steps in minutes) → review (intervals in days); a failed review
 * card lapses into relearning and returns to review afterwards. Ratings: 1 Again, 2 Hard, 3 Good, 4 Easy.
 *
 * Every function takes the clock (`now`) and, where fuzz applies, a random source (`random() → [0,1)`)
 * as arguments, so results are reproducible in tests.
 */

export const RATINGS = Object.freeze({ again: 1, hard: 2, good: 3, easy: 4 });
export const RATING_NAMES = Object.freeze({ 1: 'again', 2: 'hard', 3: 'good', 4: 'easy' });
export const CARD_STATES = Object.freeze(['new', 'learning', 'review', 'relearning']);

const MINUTE_MS = 60_000;
export const DAY_MS = 86_400_000;
/** Review cards with an interval of at least this many days count as "mature" (Anki convention). */
export const MATURE_DAYS = 21;
/** Learning cards due within this window may be shown early when nothing else is left (Anki default). */
export const LEARN_AHEAD_MS = 20 * MINUTE_MS;

export const DEFAULT_SETTINGS = Object.freeze({
  newPerDay: 20,
  reviewsPerDay: 200,
  learningSteps: Object.freeze([1, 10]), // minutes
  relearningSteps: Object.freeze([10]), // minutes
  graduatingInterval: 1, // days
  easyInterval: 4, // days
  startingEase: 2.5,
  minimumEase: 1.3,
  easyBonus: 1.3,
  hardMultiplier: 1.2,
  intervalModifier: 1,
  lapseMultiplier: 0, // share of the old interval kept after a lapse (Anki "New interval", 0%)
  minimumLapseInterval: 1, // days
  maximumInterval: 36500, // days
  leechThreshold: 8, // lapses; 0 disables leech detection
});

/** Merges stored deck settings with the defaults (unknown keys are ignored). */
export const resolveSettings = (settings = {}) => {
  const resolved = { ...DEFAULT_SETTINGS };
  for (const key of Object.keys(DEFAULT_SETTINGS)) {
    const value = settings?.[key];
    if (value === undefined || value === null) continue;
    resolved[key] = Array.isArray(value) ? [...value] : value;
  }
  return resolved;
};

/** A fresh, never-studied card's scheduling fields. */
export const newCardState = (settings = DEFAULT_SETTINGS) => ({
  state: 'new',
  step: 0,
  ease: settings.startingEase ?? DEFAULT_SETTINGS.startingEase,
  intervalDays: 0,
  repetitions: 0,
  reviewCount: 0,
  lapses: 0,
  due: null,
  lastReviewedAt: null,
  leech: false,
  suspended: false,
});

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const round2 = (value) => Math.round(value * 100) / 100;
const addMinutes = (now, minutes) => new Date(now.getTime() + Math.round(minutes * MINUTE_MS));
const addDays = (now, days) => new Date(now.getTime() + days * DAY_MS);

/**
 * Anki's interval fuzz range: no fuzz below 2 days, [2, 3] for 2 days, then ±25 % / ±15 % / ±5 %
 * (at least 1 / 2 / 4 days) for intervals under 7 / under 30 / from 30 days.
 */
export const fuzzRange = (interval) => {
  if (interval < 2) return [interval, interval];
  if (interval === 2) return [2, 3];
  let fuzz;
  if (interval < 7) fuzz = Math.max(1, Math.round(interval * 0.25));
  else if (interval < 30) fuzz = Math.max(2, Math.round(interval * 0.15));
  else fuzz = Math.max(4, Math.round(interval * 0.05));
  return [interval - fuzz, interval + fuzz];
};

/** Picks an integer interval from the fuzz range (uniform), never above `max` and never below 1. */
export const applyFuzz = (interval, random, max = Infinity) => {
  const [low, high] = fuzzRange(interval);
  const r = clamp(Number(random()) || 0, 0, 0.999999);
  const value = low + Math.floor(r * (high - low + 1));
  return clamp(value, 1, max);
};

/** Days elapsed past the due date for a review card (0 when answered on time or early). */
const daysLate = (card, now) => {
  if (!card.due) return 0;
  return Math.max(0, Math.floor((now.getTime() - new Date(card.due).getTime()) / DAY_MS));
};

/** Delay (minutes) of the Hard answer on a learning step (Anki v3 rules). */
const hardStepMinutes = (steps, step) => {
  const current = steps[step];
  if (step === 0 && steps.length > 1) return (steps[0] + steps[1]) / 2;
  if (step === 0) return Math.min(current * 1.5, current + 1440);
  return current;
};

/**
 * The three review intervals (unfuzzed) for a card in the review state, ordered so that
 * Hard < Good < Easy holds after rounding (Anki guarantees each is at least one day more).
 */
export const reviewIntervals = (card, settings, now) => {
  const s = resolveSettings(settings);
  const ivl = Math.max(1, card.intervalDays || 1);
  const late = daysLate(card, now);
  const ease = card.ease || s.startingEase;
  const cap = (value) => clamp(Math.round(value), 1, s.maximumInterval);

  const hard = cap(Math.max(ivl + 1, ivl * s.hardMultiplier * s.intervalModifier));
  const good = cap(Math.max(hard + 1, (ivl + late / 2) * ease * s.intervalModifier));
  const easy = cap(Math.max(good + 1, (ivl + late) * ease * s.easyBonus * s.intervalModifier));
  return { hard, good, easy };
};

const graduate = (card, s, now, interval, random, { fuzz = true } = {}) => {
  const days = fuzz ? applyFuzz(interval, random, s.maximumInterval) : clamp(interval, 1, s.maximumInterval);
  return {
    ...card,
    state: 'review',
    step: 0,
    intervalDays: days,
    due: addDays(now, days),
  };
};

/**
 * Computes the next scheduling state of `card` after answering with `rating` (1..4).
 * Returns `{ card, log }`: the new scheduling fields and a review-log entry
 * (`kind` = the card's state before the answer: new | learning | review | relearning).
 */
export function answerCard(card, rating, { now = new Date(), random = Math.random, settings = DEFAULT_SETTINGS } = {}) {
  if (![1, 2, 3, 4].includes(rating)) throw new RangeError(`Invalid rating: ${rating}`);
  const s = resolveSettings(settings);
  const before = {
    state: card.state || 'new',
    step: card.step || 0,
    ease: card.ease || s.startingEase,
    intervalDays: card.intervalDays || 0,
    repetitions: card.repetitions || 0,
    reviewCount: card.reviewCount || 0,
    lapses: card.lapses || 0,
    due: card.due ? new Date(card.due) : null,
    lastReviewedAt: card.lastReviewedAt ? new Date(card.lastReviewedAt) : null,
    leech: Boolean(card.leech),
    suspended: Boolean(card.suspended),
  };
  let next = { ...before, reviewCount: before.reviewCount + 1, lastReviewedAt: now };
  const passed = rating > RATINGS.again;

  if (before.state === 'new' || before.state === 'learning') {
    if (before.state === 'new') next.ease = s.startingEase;
    const steps = s.learningSteps;
    const step = before.state === 'new' ? 0 : clamp(before.step, 0, Math.max(0, steps.length - 1));
    if (rating === RATINGS.easy || !steps.length) {
      next = graduate(next, s, now, rating === RATINGS.easy ? s.easyInterval : s.graduatingInterval, random);
    } else if (rating === RATINGS.again) {
      next = { ...next, state: 'learning', step: 0, due: addMinutes(now, steps[0]) };
    } else if (rating === RATINGS.hard) {
      next = { ...next, state: 'learning', step, due: addMinutes(now, hardStepMinutes(steps, step)) };
    } else if (step + 1 >= steps.length) {
      next = graduate(next, s, now, s.graduatingInterval, random);
    } else {
      next = { ...next, state: 'learning', step: step + 1, due: addMinutes(now, steps[step + 1]) };
    }
  } else if (before.state === 'relearning') {
    const steps = s.relearningSteps;
    const step = clamp(before.step, 0, Math.max(0, steps.length - 1));
    // intervalDays already holds the reduced post-lapse interval.
    const base = Math.max(s.minimumLapseInterval, before.intervalDays || 1);
    if (rating === RATINGS.easy || !steps.length) {
      next = graduate(next, s, now, rating === RATINGS.easy ? base + 1 : base, random, { fuzz: false });
    } else if (rating === RATINGS.again) {
      next = { ...next, step: 0, due: addMinutes(now, steps[0]) };
    } else if (rating === RATINGS.hard) {
      next = { ...next, step, due: addMinutes(now, hardStepMinutes(steps, step)) };
    } else if (step + 1 >= steps.length) {
      next = graduate(next, s, now, base, random, { fuzz: false });
    } else {
      next = { ...next, step: step + 1, due: addMinutes(now, steps[step + 1]) };
    }
  } else {
    // Review card.
    if (rating === RATINGS.again) {
      const lapses = before.lapses + 1;
      const reduced = clamp(
        Math.round(before.intervalDays * s.lapseMultiplier * s.intervalModifier),
        s.minimumLapseInterval,
        s.maximumInterval,
      );
      next = {
        ...next,
        lapses,
        ease: round2(Math.max(s.minimumEase, before.ease - 0.2)),
        intervalDays: reduced,
      };
      if (s.relearningSteps.length) {
        next = { ...next, state: 'relearning', step: 0, due: addMinutes(now, s.relearningSteps[0]) };
      } else {
        next = { ...next, state: 'review', step: 0, due: addDays(now, reduced) };
      }
      if (
        s.leechThreshold > 0 &&
        lapses >= s.leechThreshold &&
        (lapses - s.leechThreshold) % Math.max(1, Math.floor(s.leechThreshold / 2)) === 0
      ) {
        // Anki: a leech is tagged at the threshold and every half-threshold after it, and suspended.
        next = { ...next, leech: true, suspended: true };
      }
    } else {
      const intervals = reviewIntervals(before, s, now);
      const chosen = rating === RATINGS.hard ? intervals.hard : rating === RATINGS.good ? intervals.good : intervals.easy;
      const easeDelta = rating === RATINGS.hard ? -0.15 : rating === RATINGS.easy ? 0.15 : 0;
      const days = applyFuzz(chosen, random, s.maximumInterval);
      next = {
        ...next,
        state: 'review',
        step: 0,
        ease: round2(Math.max(s.minimumEase, before.ease + easeDelta)),
        intervalDays: days,
        due: addDays(now, days),
      };
    }
  }

  next.repetitions = passed ? before.repetitions + 1 : 0;
  const log = {
    rating,
    kind: before.state,
    intervalBefore: before.intervalDays,
    intervalAfter: next.state === 'review' ? next.intervalDays : 0,
    easeAfter: next.ease,
    stateAfter: next.state,
    dueAfter: next.due,
    previous: before,
  };
  return { card: next, log };
}

/** Short human label for a delay in ms: "<1m", "10m", "2h", "1d", "3.5mo", "1.2y". */
export const formatDelay = (ms) => {
  const minutes = ms / MINUTE_MS;
  if (minutes < 1) return '<1m';
  if (minutes < 60) return `${Math.round(minutes)}m`;
  const hours = minutes / 60;
  if (hours < 24) return `${Math.round(hours)}h`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days}d`;
  const months = days / 30.4375;
  if (months < 12) return `${Math.round(months * 10) / 10}mo`;
  return `${Math.round((days / 365.25) * 10) / 10}y`;
};

/**
 * What each answer button would do (unfuzzed, like Anki's button labels):
 * `{ again: { due, label }, hard: …, good: …, easy: … }`.
 */
export function previewAnswers(card, { now = new Date(), settings = DEFAULT_SETTINGS } = {}) {
  const preview = {};
  for (const [name, rating] of Object.entries(RATINGS)) {
    // random 0.5 picks the centre of the fuzz range, i.e. the unfuzzed interval.
    const { card: next } = answerCard(card, rating, { now, random: () => 0.5, settings });
    const ms = Math.max(0, new Date(next.due).getTime() - now.getTime());
    preview[name] = { due: next.due, label: formatDelay(ms), state: next.state };
  }
  return preview;
}

/** Bucket used by stats and filters: new | learning | young | mature (suspension is separate). */
export const cardBucket = (card) => {
  if (!card.state || card.state === 'new') return 'new';
  if (card.state === 'learning' || card.state === 'relearning') return 'learning';
  return (card.intervalDays || 0) >= MATURE_DAYS ? 'mature' : 'young';
};

/**
 * Start and end of the student's local day containing `now`. `tzOffset` uses the sign of
 * JavaScript's Date#getTimezoneOffset (minutes; UTC+4 → -240).
 */
export const dayBounds = (now = new Date(), tzOffset = 0) => {
  const localMs = now.getTime() - tzOffset * MINUTE_MS;
  const startLocal = Math.floor(localMs / DAY_MS) * DAY_MS;
  const start = new Date(startLocal + tzOffset * MINUTE_MS);
  return { start, end: new Date(start.getTime() + DAY_MS) };
};

/**
 * Orders a study session: learning cards first (by due time), then reviews and new cards
 * interleaved evenly (Anki's "mix new cards with reviews").
 */
export const interleave = (reviews, fresh) => {
  if (!fresh.length) return [...reviews];
  if (!reviews.length) return [...fresh];
  const result = [];
  const total = reviews.length + fresh.length;
  let r = 0;
  let n = 0;
  for (let i = 0; i < total; i += 1) {
    // Place a new card whenever its share of the session so far falls behind.
    const wantNew = n < fresh.length && (r >= reviews.length || (n + 1) / fresh.length <= (r + 1) / reviews.length);
    if (wantNew) result.push(fresh[n++]);
    else result.push(reviews[r++]);
  }
  return result;
};
