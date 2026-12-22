/**
 * Deterministic study-plan builder (no AI). Pure function: same input → same plan.
 *
 * Layout of the study window (today … day before the exam):
 *   learn days (topics in course order, grouped by content size)
 *   + spaced review days (after every 3 learn days)
 *   + an optional mid-way mock exam (long windows)
 *   + a mock exam near the end
 *   + a light final review on the last day
 */

const DAY_MS = 24 * 60 * 60 * 1000;
export const DEFAULT_STUDY_DAYS = 7;
export const MAX_STUDY_DAYS = 42;
const LEARN_DAYS_PER_REVIEW = 3;

const startOfDayUTC = (value) => {
  const d = new Date(value);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
};

const addDays = (date, n) => new Date(date.getTime() + n * DAY_MS);

const roundTo5 = (n) => Math.max(5, Math.round(n / 5) * 5);

const clipTitle = (s, max = 300) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);

const topicId = (t) => String(t.id ?? t._id ?? '');

const topicWeight = (t) => {
  const size =
    String(t.explanation || '').length +
    String(t.summary || '').length +
    (t.keyPoints || []).join(' ').length +
    (t.keyTerms || []).length * 80;
  return Math.max(1, size);
};

const joinTitles = (titles) => {
  if (titles.length <= 2) return titles.join(' & ');
  return `${titles.slice(0, 2).join(', ')} +${titles.length - 2} more`;
};

/** Splits topics (in order) into `days` contiguous non-empty groups of roughly equal weight. */
export const partitionTopics = (topics, days) => {
  const weights = topics.map(topicWeight);
  const groups = [];
  let idx = 0;
  for (let d = 0; d < days && idx < topics.length; d += 1) {
    const daysLeft = days - d;
    if (daysLeft === 1) {
      groups.push(topics.slice(idx));
      break;
    }
    const remainingWeight = weights.slice(idx).reduce((a, b) => a + b, 0);
    const target = remainingWeight / daysLeft;
    const group = [topics[idx]];
    let w = weights[idx];
    idx += 1;
    while (idx < topics.length && topics.length - idx > daysLeft - 1 && w + weights[idx] / 2 <= target) {
      group.push(topics[idx]);
      w += weights[idx];
      idx += 1;
    }
    groups.push(group);
  }
  return groups;
};

/** Number of study days and the first study day. */
export const resolveWindow = (examDate, today) => {
  const start = startOfDayUTC(today);
  if (!examDate || Number.isNaN(new Date(examDate).getTime())) {
    return { start, days: DEFAULT_STUDY_DAYS, examDay: null };
  }
  const examDay = startOfDayUTC(examDate);
  const diff = Math.round((examDay - start) / DAY_MS);
  if (diff < 0) return { start, days: DEFAULT_STUDY_DAYS, examDay: null }; // exam in the past
  if (diff === 0) return { start, days: 1, examDay }; // exam today: one short revision session
  if (diff > MAX_STUDY_DAYS) return { start: addDays(examDay, -MAX_STUDY_DAYS), days: MAX_STUDY_DAYS, examDay };
  return { start, days: diff, examDay };
};

/**
 * Study days of one subject among several: about one topic a day, on every `every`-th day, so that the
 * tasks of all subjects do not fall on the same date. Before an exam the days are drawn closer
 * together when there would be too few of them.
 */
const spreadDays = ({ days, examDay }, topicCount, { every = 1, offset = 0 }) => {
  const needed = topicCount ? topicCount + Math.ceil(topicCount / LEARN_DAYS_PER_REVIEW) + 2 : 2;
  if (!examDay) return { totalDays: Math.min(needed, MAX_STUDY_DAYS), dayAt: (i) => offset + i * every };
  const shift = Math.min(offset, Math.max(0, days - 1));
  const room = days - shift;
  const totalDays = Math.min(room, Math.max(Math.floor((room - 1) / every) + 1, needed));
  return { totalDays, dayAt: (i) => shift + (totalDays > 1 ? Math.round((i * (room - 1)) / (totalDays - 1)) : 0) };
};

const learnTasks = (group, questionCounts, previousGroup) => {
  const tasks = [];
  if (previousGroup?.length) tasks.push(`Quick recap (10 min): key points of ${joinTitles(previousGroup.map((t) => t.title))}`);
  for (const t of group) {
    const count = questionCounts.get(topicId(t));
    tasks.push(`Read notes: ${t.title}`);
    tasks.push(`Learn the key terms of ${t.title}`);
    tasks.push(count ? `Answer the ${count} practice questions for ${t.title}` : `Write a short summary of ${t.title} from memory`);
  }
  return tasks;
};

const learnMinutes = (group) =>
  Math.min(240, roundTo5(group.reduce((sum, t) => sum + 30 + Math.min(60, topicWeight(t) / 150), 0)));

/**
 * @param {{ topics: Array<{ id|_id, title, explanation?, summary?, keyPoints?, keyTerms?, questionCount? }>,
 *           examDate?: Date|string|null, today?: Date }} input
 * @returns {{ examDate: Date|null, days: Array<{ date, title, topics, tasks, minutes, kind }>, tips: string[] }}
 */
export function buildStudyPlan({ topics = [], examDate = null, today = new Date(), spread = null, learnedIds = new Set() } = {}) {
  const ordered = [...topics].filter((t) => t && t.title).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const questionCounts = new Map(ordered.map((t) => [topicId(t), t.questionCount || 0]));
  const window = resolveWindow(examDate, today);
  const { start, examDay } = window;
  const known = ordered.filter((t) => learnedIds.has(topicId(t)));
  const toLearn = ordered.filter((t) => !learnedIds.has(topicId(t)));
  const { totalDays, dayAt } = spread ? spreadDays(window, toLearn.length, spread) : { totalDays: window.days, dayAt: (i) => i };
  const withDates = (days) => days.map((day, i) => ({ date: addDays(start, dayAt(i)), ...day }));
  const allIds = ordered.map(topicId);
  const allTitles = ordered.map((t) => t.title);

  const plan = [];
  const pushDay = (day) => plan.push({ ...day, title: clipTitle(day.title) });

  if (totalDays === 1) {
    pushDay({
      kind: 'review',
      title: 'Exam-day revision',
      topics: allIds,
      tasks: [
        'Skim the summary and key points of every topic',
        'Go through the key terms (glossary) once',
        'Answer a few high-likelihood practice questions',
        'Stay calm: rest and eat well before the exam',
      ],
      minutes: 90,
    });
    return { examDate: examDay, days: withDates(plan), tips: tipsFor(ordered.length, totalDays) };
  }

  const hasFinal = totalDays >= 2;
  const mockCount = totalDays >= 12 ? 2 : totalDays >= 3 ? 1 : 0;
  const remaining = totalDays - (hasFinal ? 1 : 0) - mockCount;

  const spacedReviews = remaining >= 5 ? Math.floor(remaining / (LEARN_DAYS_PER_REVIEW + 1)) : 0;
  let learnDays = remaining - spacedReviews;
  // Fewer topics than learn days: the spare days become extra review days.
  if (ordered.length && learnDays > toLearn.length) learnDays = toLearn.length;
  if (!known.length) learnDays = Math.max(1, learnDays);
  const reviewSlots = Math.max(0, remaining - learnDays);

  const groups = toLearn.length ? partitionTopics(toLearn, learnDays) : [];
  const sequence = [];
  let reviewsLeft = reviewSlots;
  for (let i = 0; i < learnDays; i += 1) {
    sequence.push({ type: 'learn', group: groups[i] || [] });
    if ((i + 1) % LEARN_DAYS_PER_REVIEW === 0 && reviewsLeft > 0 && i < learnDays - 1) {
      sequence.push({ type: 'review' });
      reviewsLeft -= 1;
    }
  }
  for (; reviewsLeft > 0; reviewsLeft -= 1) sequence.push({ type: 'review' });
  if (mockCount === 2) sequence.splice(Math.ceil(sequence.length / 2), 0, { type: 'mock', mid: true });
  if (mockCount >= 1) sequence.push({ type: 'mock' });
  if (hasFinal) sequence.push({ type: 'final' });

  let learned = [...known]; // topics learned so far (in order)
  let sinceLastReview = [];
  let previousGroup = null;
  let reviewRound = 0;
  for (const entry of sequence) {
    if (entry.type === 'learn') {
      const group = entry.group;
      if (!group.length) {
        pushDay({
          kind: 'learn',
          title: 'Read through your materials',
          topics: [],
          tasks: ['Read your uploaded materials and mark what you do not understand'],
          minutes: 60,
        });
        continue;
      }
      pushDay({
        kind: 'learn',
        title: `Learn: ${joinTitles(group.map((t) => t.title))}`,
        topics: group.map(topicId),
        tasks: learnTasks(group, questionCounts, previousGroup),
        minutes: learnMinutes(group),
      });
      learned = [...learned, ...group];
      sinceLastReview = [...sinceLastReview, ...group];
      previousGroup = group;
    } else if (entry.type === 'review') {
      // Spaced repetition: everything since the last review plus a rotating set of older topics.
      const older = learned.filter((t) => !sinceLastReview.includes(t));
      const rotate = older.length ? older.slice((reviewRound * 2) % older.length).concat(older).slice(0, 2) : [];
      const focus = sinceLastReview.length ? [...sinceLastReview, ...rotate] : learned.length ? learned : ordered;
      const unique = [...new Map(focus.map((t) => [topicId(t), t])).values()];
      const titles = unique.map((t) => t.title);
      pushDay({
        kind: 'review',
        title: titles.length ? `Review: ${joinTitles(titles)}` : 'Review day',
        topics: unique.map(topicId),
        tasks: titles.length
          ? [
              `Re-read the key points of ${joinTitles(titles)}`,
              'Retry the practice questions you got wrong',
              'Explain each topic out loud in 2 minutes without notes',
              'Write the key terms and their definitions from memory, then check',
            ]
          : ['Review your notes and practice questions'],
        minutes: roundTo5(Math.min(120, 30 + unique.length * 15)),
      });
      sinceLastReview = [];
      reviewRound += 1;
    } else if (entry.type === 'mock') {
      const covered = entry.mid ? learned : ordered;
      const count = entry.mid ? 10 : Math.min(30, Math.max(10, ordered.length * 2));
      pushDay({
        kind: 'mock',
        title: entry.mid ? 'Mid-way mock exam' : 'Full mock exam',
        topics: (covered.length ? covered : ordered).map(topicId),
        tasks: [
          `Take a ${count}-question mock exam${entry.mid ? ' on the topics learned so far' : ' covering all topics'}`,
          'Read the feedback for every answer and note your mistakes',
          'Re-read the notes of the 2-3 weakest topics',
        ],
        minutes: entry.mid ? 60 : 90,
      });
    } else {
      pushDay({
        kind: 'review',
        title: 'Final light review',
        topics: allIds,
        tasks: [
          `Skim the summaries and key terms of all topics${allTitles.length ? ` (${allTitles.length})` : ''}`,
          'Look again at your weakest topics only — no new material today',
          'Prepare what you need for the exam and get a good night\'s sleep',
        ],
        minutes: 60,
      });
    }
  }

  return { examDate: examDay, days: withDates(plan), tips: tipsFor(ordered.length, totalDays) };
}

const tipsFor = (topicCount, days) => {
  const tips = [
    'Study in focused blocks of 25-50 minutes with short breaks.',
    'Test yourself (practice questions, explaining aloud) instead of only re-reading.',
    'Answer open questions in academic English, using the key terms in your answers.',
    'Mark anything flagged as "not in your materials" and check it with your lecture notes.',
  ];
  if (topicCount > days * 2) tips.push('You have many topics for the time left: focus first on the high-likelihood questions.');
  return tips;
};
