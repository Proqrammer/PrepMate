import { t } from '../../i18n/core.js';
import { daysUntil, formatLongDate } from '../../utils/formatDate.js';

/** Questions under their group headings, in the order of the list; those without a group come last. */
export function groupQuestions(questions) {
  const groups = new Map();
  for (const question of questions) {
    const title = question.group?.trim() || '';
    if (!groups.has(title)) groups.set(title, { title, questions: [] });
    groups.get(title).questions.push(question);
  }
  const loose = groups.get('');
  groups.delete('');
  return loose ? [...groups.values(), loose] : [...groups.values()];
}

/** "Exam on Thursday 14 January", or what is known instead. */
export function examLine(examDate) {
  const days = daysUntil(examDate);
  if (days === null) return t('courses.noExamDate');
  if (days === 0) return t('dates.examToday');
  if (days === 1) return t('dates.examTomorrow');
  return t(days < 0 ? 'courses.examWas' : 'courses.examOn', { date: formatLongDate(examDate) });
}

/** Colour of a state word: what the student knows, a real problem, or neither. */
export const stateTone = (state) => (state === 'gap' ? 'problem' : state === 'none' ? 'quiet' : 'knows');
