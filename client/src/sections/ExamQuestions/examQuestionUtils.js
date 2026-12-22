import { CircleAlert, CircleCheck, CircleDashed, CircleHelp } from 'lucide-react';
import { t } from '../../i18n/core.js';

export const MATCH_META = {
  strong: { get label() { return t('examQuestions.match.strong'); }, tone: 'success', icon: CircleCheck, get hint() { return t('examQuestions.match.strongHint'); } },
  weak: { get label() { return t('examQuestions.match.partial'); }, tone: 'warning', icon: CircleHelp, get hint() { return t('examQuestions.match.partialHint'); } },
  none: { get label() { return t('examQuestions.match.none'); }, tone: 'danger', icon: CircleAlert, get hint() { return t('examQuestions.match.noneHint'); } },
  pending: { get label() { return t('examQuestions.match.pending'); }, tone: 'neutral', icon: CircleDashed, hint: '' },
};

export const CONFIDENCE_OPTIONS = [
  { value: 'not_ready', get label() { return t('examQuestions.confidence.notReady'); } },
  { value: 'almost', get label() { return t('examQuestions.confidence.almost'); } },
  { value: 'ready', get label() { return t('examQuestions.confidence.ready'); } },
];
export const CONFIDENCE_LABELS = { get not_ready() { return t('examQuestions.confidence.notReady'); }, get almost() { return t('examQuestions.confidence.almost'); }, get ready() { return t('examQuestions.confidence.ready'); } };
export const CONFIDENCE_TONES = { not_ready: 'danger', almost: 'warning', ready: 'success' };

export const KIND_LABELS = { get definition() { return t('examQuestions.kinds.definition'); }, get explanation() { return t('common.explanation'); }, get example() { return t('examQuestions.kinds.example'); }, get list() { return t('cheatSheet.kinds.list'); } };

/** Groups questions by their list heading, keeping list order. */
export function groupQuestions(questions) {
  const groups = [];
  for (const question of questions) {
    const label = question.group ?? '';
    const last = groups.at(-1);
    if (last && last.label === label) last.items.push(question);
    else groups.push({ label, items: [question] });
  }
  return groups;
}

export const notesLink = (subjectId, topicId) => `/subjects/${subjectId}?tab=notes&topic=${topicId}`;
export const questionLink = (subjectId, questionId) => `/subjects/${subjectId}?tab=questions&question=${questionId}`;
