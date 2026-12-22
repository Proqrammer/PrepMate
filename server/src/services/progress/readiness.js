/**
 * Readiness model and dashboard building blocks (pure, no database).
 *
 * readiness (0-100) = 100 * sum(weight_c * value_c) / sum(weight_c), over the components c that
 * apply (value != null). Components (value 0..1):
 *   mastery    0.50  mean over ALL topics of mastery * (0.6 + 0.4 * confidence); never practised = 0,
 *                    so it rewards both coverage and how well each topic is known
 *   mocks      0.30  recency-weighted mean of the last 5 completed mock scores / 10 (half-life 10 days,
 *                    timed exam-mode attempts count 1.25x); 0 when no mock exam was taken yet
 *   plan       0.20  share of the study-plan tasks due by today (local calendar) that are ticked;
 *                    left out when there is no plan or nothing is due yet
 *   flashcards 0.15  retention of the last 30 days: share of flashcard reviews not rated "again" (rating >= 2);
 *                    left out until there are FLASHCARD_MIN_REVIEWS reviews (students who do not use flashcards
 *                    are not affected). Further inputs can be added via `extraComponents`.
 * Days to the exam set the pace status: how many readiness points per day are still needed to reach
 * READY_TARGET by the exam (`paceStatus`) and the urgency of the recommendations.
 */
import { DAY_MS, dayNumber, keyFromDayNumber, localDayKey, utcDayKey } from './time.js';
import { sortWeakestFirst } from './mastery.js';

export const READINESS_WEIGHTS = Object.freeze({ mastery: 0.5, mocks: 0.3, plan: 0.2, flashcards: 0.15 });
export const READY_TARGET = 80;
export const MOCK_HALF_LIFE_DAYS = 10;
export const MOCKS_CONSIDERED = 5;
export const ACTIVITY_DAYS = 30;
export const FLASHCARD_MIN_REVIEWS = 5;

const round2 = (n) => Math.round(n * 100) / 100;

export function masteryComponent(masteryTopics) {
  if (!masteryTopics.length) return { value: null, detail: 'No topics yet' };
  const sum = masteryTopics.reduce(
    (acc, t) => acc + (t.level === 'not_started' ? 0 : t.mastery * (0.6 + 0.4 * t.confidence)),
    0,
  );
  const practised = masteryTopics.filter((t) => t.level !== 'not_started').length;
  return {
    value: round2(sum / masteryTopics.length),
    detail: `${practised} of ${masteryTopics.length} topics practised`,
  };
}

/** completedMocks: [{ completedAt, totalScore, mode }] */
export function mockComponent(completedMocks, now = new Date()) {
  const recent = [...completedMocks]
    .filter((m) => typeof m.totalScore === 'number' && m.completedAt)
    .sort((a, b) => new Date(b.completedAt) - new Date(a.completedAt))
    .slice(0, MOCKS_CONSIDERED);
  if (!recent.length) return { value: 0, detail: 'No mock exam taken yet' };
  let weight = 0;
  let sum = 0;
  for (const m of recent) {
    const age = Math.max(0, (now - new Date(m.completedAt)) / DAY_MS);
    const w = 0.5 ** (age / MOCK_HALF_LIFE_DAYS) * (m.mode === 'exam' ? 1.25 : 1);
    weight += w;
    sum += w * (m.totalScore / 10);
  }
  return { value: round2(sum / weight), detail: `Based on your last ${recent.length} mock ${recent.length === 1 ? 'exam' : 'exams'}` };
}

/**
 * plan: StudyPlan ({ days: [{ date, tasks }] }) or null; done: Set of "day:task" keys.
 * Returns the component plus counts used by the dashboard.
 */
export function planComponent(plan, done, todayKey) {
  const empty = { value: null, detail: 'No study plan yet', total: 0, completed: 0, due: 0, completedDue: 0, overdue: 0 };
  if (!plan?.days?.length) return empty;
  const today = dayNumber(todayKey);
  let total = 0;
  let completed = 0;
  let due = 0;
  let completedDue = 0;
  let overdue = 0;
  plan.days.forEach((day, d) => {
    const dayNo = dayNumber(utcDayKey(day.date));
    (day.tasks ?? []).forEach((_, t) => {
      const ticked = done.has(`${d}:${t}`);
      total += 1;
      if (ticked) completed += 1;
      if (dayNo <= today) {
        due += 1;
        if (ticked) completedDue += 1;
        else if (dayNo < today) overdue += 1;
      }
    });
  });
  const value = due ? round2(completedDue / due) : null;
  const detail = due ? `${completedDue} of ${due} tasks due so far are done` : 'No plan tasks due yet';
  return { value, detail, total, completed, due, completedDue, overdue };
}

/** reviews: [{ rating 1..4, reviewedAt }] of the last ACTIVITY_DAYS days. */
export function flashcardComponent(reviews, now = new Date()) {
  const since = now.getTime() - ACTIVITY_DAYS * DAY_MS;
  const recent = reviews.filter((r) => r.reviewedAt && new Date(r.reviewedAt).getTime() >= since);
  if (recent.length < FLASHCARD_MIN_REVIEWS) {
    return {
      value: null,
      detail: recent.length ? `Counts after ${FLASHCARD_MIN_REVIEWS} reviews (${recent.length} so far)` : 'No flashcard reviews yet',
      reviews: recent.length,
    };
  }
  const remembered = recent.filter((r) => r.rating >= 2).length;
  return {
    value: round2(remembered / recent.length),
    detail: `${remembered} of ${recent.length} reviews remembered in the last ${ACTIVITY_DAYS} days`,
    reviews: recent.length,
  };
}

/** Readiness from components [{ id, label, weight, value, detail }]; null values are left out. */
export function combineReadiness(components) {
  const active = components.filter((c) => typeof c.value === 'number');
  const weight = active.reduce((sum, c) => sum + c.weight, 0);
  const score = weight ? Math.round((100 * active.reduce((sum, c) => sum + c.weight * c.value, 0)) / weight) : 0;
  return {
    score: Math.min(100, Math.max(0, score)),
    components: components.map((c) => ({
      ...c,
      included: typeof c.value === 'number',
      share: typeof c.value === 'number' && weight ? round2(c.weight / weight) : 0,
    })),
  };
}

/** Points per day still needed to reach READY_TARGET by the exam, and a status label. */
export function paceStatus(score, daysToExam) {
  if (daysToExam === null || daysToExam === undefined) return { status: 'no_date', pointsPerDay: null };
  if (daysToExam < 0) return { status: 'past', pointsPerDay: null };
  if (score >= READY_TARGET) return { status: 'ready', pointsPerDay: 0 };
  const pointsPerDay = Math.round(((READY_TARGET - score) / Math.max(1, daysToExam)) * 10) / 10;
  let status = 'at_risk';
  if (pointsPerDay <= 3) status = 'on_track';
  else if (pointsPerDay <= 6) status = 'behind';
  return { status, pointsPerDay };
}

/** Completed mocks in time order, plus direction (mean of the last 3 vs the 3 before). */
export function scoreTrend(completedMocks, limit = 12) {
  const points = [...completedMocks]
    .filter((m) => typeof m.totalScore === 'number' && m.completedAt)
    .sort((a, b) => new Date(a.completedAt) - new Date(b.completedAt))
    .slice(-limit)
    .map((m) => ({
      id: String(m._id ?? m.id),
      completedAt: m.completedAt,
      score: m.totalScore,
      mode: m.mode ?? 'practice',
      focus: m.focus ?? 'all',
      itemCount: m.itemCount ?? m.items?.length ?? 0,
    }));
  let direction = null;
  if (points.length >= 2) {
    const last = points.slice(-3);
    const before = points.slice(-6, -3);
    const reference = before.length ? before : points.slice(0, 1);
    const mean = (list) => list.reduce((sum, p) => sum + p.score, 0) / list.length;
    const diff = mean(last) - mean(reference);
    direction = diff >= 0.5 ? 'improving' : diff <= -0.5 ? 'declining' : 'steady';
  }
  return { points, direction };
}

/**
 * events: [{ at, kind }] with kind 'mock' | 'practice' | 'plan' (| 'flashcards' later).
 * Returns the last `days` local days (oldest first) with counts per kind, active days and streak.
 */
export function buildActivity(events, { now = new Date(), tz = 'UTC', days = ACTIVITY_DAYS } = {}) {
  const today = dayNumber(localDayKey(now, tz));
  const first = today - days + 1;
  const buckets = new Map();
  for (let n = first; n <= today; n += 1) buckets.set(n, { date: keyFromDayNumber(n), total: 0, byKind: {} });
  for (const event of events) {
    if (!event?.at) continue;
    const key = localDayKey(event.at, tz);
    if (!key) continue;
    const bucket = buckets.get(dayNumber(key));
    if (!bucket) continue;
    bucket.total += 1;
    bucket.byKind[event.kind] = (bucket.byKind[event.kind] ?? 0) + 1;
  }
  const list = [...buckets.values()];
  let streak = 0;
  // A streak still counts when today has no activity yet (it ends only after a missed full day).
  for (let i = list.length - 1; i >= 0; i -= 1) {
    if (list[i].total > 0) streak += 1;
    else if (i !== list.length - 1) break;
  }
  return {
    days: list,
    activeDays: list.filter((d) => d.total > 0).length,
    total: list.reduce((sum, d) => sum + d.total, 0),
    streak,
    max: list.reduce((m, d) => Math.max(m, d.total), 0),
  };
}

const pct = (value) => `${Math.round((value ?? 0) * 100)}%`;
const quoteList = (titles, max = 2) =>
  titles.length <= max ? titles.map((t) => `“${t}”`).join(' and ') : `${titles.slice(0, max).map((t) => `“${t}”`).join(', ')} and ${titles.length - max} more`;

/**
 * Ordered "what to do next" list (max 5). Each item: { id, type, title, detail, topicId? }.
 * Types the client maps to actions: generate, setExamDate, practiseTopic, weakMock, startTopics,
 * timedMock, plan, mock.
 */
export function buildRecommendations({
  masteryTopics,
  questionCount,
  hasExamDate,
  daysToExam,
  completedMocks,
  planStats,
  now = new Date(),
}) {
  const recs = [];
  if (!masteryTopics.length) {
    recs.push({
      id: 'generate',
      type: 'generate',
      title: 'Generate your study pack',
      detail: 'Upload your course materials and press Generate to get notes, questions and a plan.',
    });
    if (!hasExamDate) {
      recs.push({ id: 'exam-date', type: 'setExamDate', title: 'Set your exam date', detail: 'PrepMate uses it for your study plan and your readiness pace.' });
    }
    return recs;
  }

  const sorted = sortWeakestFirst(masteryTopics);
  const weak = sorted.filter((t) => t.level === 'weak');
  const notStarted = sorted.filter((t) => t.level === 'not_started');
  const examSoon = typeof daysToExam === 'number' && daysToExam >= 0 && daysToExam <= 21;

  if (!hasExamDate) {
    recs.push({ id: 'exam-date', type: 'setExamDate', title: 'Set your exam date', detail: 'PrepMate uses it for your study plan and your readiness pace.' });
  }
  for (const t of weak.slice(0, 2)) {
    recs.push({
      id: `weak-${t.topicId}`,
      type: 'practiseTopic',
      topicId: t.topicId,
      title: `Practise “${t.title}” (weak)`,
      detail: `${pct(t.mastery)} mastery from ${t.answered} ${t.answered === 1 ? 'answer' : 'answers'}. Re-read the notes, then answer its questions.`,
    });
  }
  if (questionCount > 0 && weak.length + notStarted.length >= 2) {
    recs.push({
      id: 'weak-mock',
      type: 'weakMock',
      title: 'Take a weak-topics mock exam',
      detail: `Most questions come from your weakest and unpractised topics, with a few others for review.`,
    });
  }
  if (notStarted.length) {
    recs.push({
      id: 'start-topics',
      type: 'startTopics',
      topicId: notStarted[0].topicId,
      title: notStarted.length === 1 ? 'Start your untouched topic' : `Start ${notStarted.length} untouched topics`,
      detail: `You have not answered any questions on ${quoteList(notStarted.map((t) => t.title))} yet.`,
    });
  }

  const weekAgo = now.getTime() - 7 * DAY_MS;
  const recentTimed = completedMocks.some((m) => m.mode === 'exam' && new Date(m.completedAt).getTime() >= weekAgo);
  const practisedAll = notStarted.length === 0;
  if (questionCount > 0 && !recentTimed && (examSoon || completedMocks.length >= 2 || practisedAll)) {
    recs.push({
      id: 'timed-mock',
      type: 'timedMock',
      title: 'Take a timed mock exam',
      detail: 'Practise under exam conditions: a time limit and no feedback until you submit.',
    });
  }
  if (planStats?.overdue > 0) {
    recs.push({
      id: 'plan',
      type: 'plan',
      title: 'Catch up on your study plan',
      detail: `${planStats.overdue} ${planStats.overdue === 1 ? 'task' : 'tasks'} from earlier days ${planStats.overdue === 1 ? 'is' : 'are'} not ticked yet.`,
    });
  }
  if (questionCount > 0 && completedMocks.length === 0 && !recs.some((r) => r.type === 'weakMock' || r.type === 'timedMock')) {
    recs.push({ id: 'first-mock', type: 'mock', title: 'Take your first mock exam', detail: 'Start with 5 questions to see where you stand.' });
  }
  if (!recs.length) {
    recs.push({
      id: 'keep-fresh',
      type: questionCount > 0 ? 'mock' : 'plan',
      title: 'Keep it fresh',
      detail: 'Your topics look strong. A short mock exam every few days keeps them that way.',
    });
  }
  return recs.slice(0, 5);
}
