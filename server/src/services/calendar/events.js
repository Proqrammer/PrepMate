/**
 * Calendar events of a subject: study-plan days (all-day events) and the exam (with reminders).
 * Pure: takes plain objects, returns arrays of property lines for ics.js#buildCalendar.
 */
import { addDaysUTC, escapeText, formatDate, formatDateTime, isDateOnly, property } from './ics.js';

export const UID_DOMAIN = 'prepmate';
// SEQUENCE = seconds since this epoch of the last change, so every revision gets a higher number.
const SEQUENCE_EPOCH = Date.UTC(2024, 0, 1);
const TIMED_EXAM_MINUTES = 120;

const KIND_LABELS = { learn: 'Learn', review: 'Review', mock: 'Mock exam', rest: 'Rest' };

/** Monotonic revision number from a timestamp (seconds since 2024-01-01, ≥ 0). */
export const sequenceOf = (at) => Math.max(0, Math.floor((new Date(at ?? 0).getTime() - SEQUENCE_EPOCH) / 1000));

const latest = (...dates) =>
  dates
    .filter(Boolean)
    .map((d) => new Date(d))
    .filter((d) => !Number.isNaN(d.getTime()))
    .reduce((max, d) => (d > max ? d : max), new Date(SEQUENCE_EPOCH));

export function formatMinutes(minutes) {
  if (!minutes) return '';
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
}

export const subjectUrl = (baseUrl, subjectId, tab) =>
  `${String(baseUrl || '').replace(/\/+$/, '')}/subjects/${subjectId}${tab ? `?tab=${tab}` : ''}`;

/** Stable UIDs: re-importing or refreshing a subscription updates events instead of duplicating them. */
export const planDayUid = (subjectId, date) => `plan-${subjectId}-${formatDate(date)}@${UID_DOMAIN}`;
export const examUid = (subjectId) => `exam-${subjectId}@${UID_DOMAIN}`;

const commonLines = ({ uid, stamp, modified, sequence, summary, description, url, categories }) => {
  const lines = [
    `UID:${uid}`,
    `DTSTAMP:${formatDateTime(stamp)}`,
    `LAST-MODIFIED:${formatDateTime(modified)}`,
    `SEQUENCE:${sequence}`,
    property('SUMMARY', escapeText(summary)),
  ];
  if (description) lines.push(property('DESCRIPTION', escapeText(description)));
  if (url) lines.push(property('URL', url, { VALUE: 'URI' }));
  if (categories) lines.push(property('CATEGORIES', escapeText(categories)));
  return lines;
};

/**
 * One all-day event per study-plan day (rest days without tasks are skipped).
 * @param {{ subject: { id, name }, plan: { days, generatedAt, updatedAt }, done?: Map|Set, ticksAt?: Date,
 *           topicTitles?: Map<string,string>, baseUrl: string, now: Date }} input
 */
export function planDayEvents({ subject, plan, done = new Map(), ticksAt = null, topicTitles = new Map(), baseUrl, now = new Date() }) {
  if (!plan?.days?.length) return [];
  const modified = latest(plan.generatedAt, plan.updatedAt, ticksAt);
  const url = subjectUrl(baseUrl, subject.id, 'plan');
  const events = [];
  const seenUids = new Map();
  plan.days.forEach((day, dayIndex) => {
    const tasks = day.tasks ?? [];
    if (day.kind === 'rest' && !tasks.length) return;
    const kind = KIND_LABELS[day.kind] ?? KIND_LABELS.learn;
    const minutes = formatMinutes(day.minutes);
    const topics = (day.topics ?? []).map((id) => topicTitles.get(String(id))).filter(Boolean);
    const doneCount = tasks.filter((_, i) => done.has(`${dayIndex}:${i}`)).length;
    const description = [
      [kind, minutes && `about ${minutes}`].filter(Boolean).join(' · '),
      topics.length ? `Topics: ${topics.join('; ')}` : '',
      tasks.length ? `Tasks (${doneCount}/${tasks.length} done):` : '',
      ...tasks.map((task, i) => `${done.has(`${dayIndex}:${i}`) ? '✓' : '•'} ${task}`),
    ]
      .filter(Boolean)
      .concat('', `Open in PrepMate: ${url}`)
      .join('\n');
    const allDone = tasks.length > 0 && doneCount === tasks.length;
    const baseUid = planDayUid(subject.id, day.date);
    const seq = (seenUids.get(baseUid) ?? 0) + 1;
    seenUids.set(baseUid, seq);
    const uid = seq === 1 ? baseUid : baseUid.replace(`@${UID_DOMAIN}`, `-${seq}@${UID_DOMAIN}`);
    events.push([
      ...commonLines({
        uid,
        stamp: now,
        modified,
        sequence: sequenceOf(modified),
        summary: `${allDone ? '✓ ' : ''}${subject.name}: ${day.title}`,
        description,
        url,
        categories: 'Study',
      }),
      `DTSTART;VALUE=DATE:${formatDate(day.date)}`,
      `DTEND;VALUE=DATE:${formatDate(addDaysUTC(day.date, 1))}`,
      'TRANSP:TRANSPARENT',
      'STATUS:CONFIRMED',
    ]);
  });
  return events;
}

const alarm = (trigger, description) => ['BEGIN:VALARM', 'ACTION:DISPLAY', property('DESCRIPTION', escapeText(description)), trigger, 'END:VALARM'];

/**
 * The exam as an event with two reminders. Date-only exams (midnight UTC) become all-day events with
 * reminders at 09:00 the day before and 07:00 on the day (relative to the start of the floating day);
 * exams with a time become a 2-hour event with reminders 1 day and 2 hours before.
 */
export function examEvent({ subject, baseUrl, now = new Date() }) {
  if (!subject?.examDate) return null;
  const start = new Date(subject.examDate);
  if (Number.isNaN(start.getTime())) return null;
  const modified = latest(subject.updatedAt, subject.createdAt);
  const url = subjectUrl(baseUrl, subject.id, 'progress');
  const lines = commonLines({
    uid: examUid(subject.id),
    stamp: now,
    modified,
    sequence: sequenceOf(modified),
    summary: `Exam: ${subject.name}`,
    description: `Exam day for ${subject.name}. Good luck!\n\nCheck your readiness in PrepMate: ${url}`,
    url,
    categories: 'Exam',
  });
  const reminder = `Exam tomorrow: ${subject.name}`;
  if (isDateOnly(start)) {
    lines.push(
      `DTSTART;VALUE=DATE:${formatDate(start)}`,
      `DTEND;VALUE=DATE:${formatDate(addDaysUTC(start, 1))}`,
      'TRANSP:OPAQUE',
      'STATUS:CONFIRMED',
      ...alarm('TRIGGER:-PT15H', reminder),
      ...alarm('TRIGGER;RELATED=START:PT7H', `Exam today: ${subject.name}`),
    );
  } else {
    lines.push(
      `DTSTART:${formatDateTime(start)}`,
      `DTEND:${formatDateTime(new Date(start.getTime() + TIMED_EXAM_MINUTES * 60_000))}`,
      'TRANSP:OPAQUE',
      'STATUS:CONFIRMED',
      ...alarm('TRIGGER:-P1D', reminder),
      ...alarm('TRIGGER:-PT2H', `Exam in 2 hours: ${subject.name}`),
    );
  }
  return lines;
}
