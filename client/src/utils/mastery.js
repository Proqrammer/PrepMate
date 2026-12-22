import { CircleCheck, CircleDashed, CircleDot, TriangleAlert } from 'lucide-react';
import { t } from '../i18n/core.js';
import { formatPercent } from '../i18n/format.js';

/** Display data for mastery levels (always shown with an icon and a label, never colour alone). */
export const LEVELS = {
  weak: { get label() { return t('mastery.levels.weak'); }, icon: TriangleAlert, tone: 'danger' },
  not_started: { get label() { return t('mastery.levels.notStarted'); }, icon: CircleDashed, tone: 'neutral' },
  developing: { get label() { return t('mastery.levels.developing'); }, icon: CircleDot, tone: 'warning' },
  strong: { get label() { return t('mastery.levels.strong'); }, icon: CircleCheck, tone: 'success' },
};

export const LEVEL_ORDER = ['weak', 'not_started', 'developing', 'strong'];

export const percent = (value) => (typeof value === 'number' ? formatPercent(value) : '—');

export function confidenceLabel(confidence) {
  if (confidence >= 0.75) return t('mastery.confidence.high');
  if (confidence >= 0.4) return t('mastery.confidence.medium');
  return t('mastery.confidence.low');
}

/** Readiness tone on the 0-100 scale. */
export function readinessTone(score) {
  if (score >= 75) return 'success';
  if (score >= 45) return 'warning';
  return 'danger';
}

export const PACE_TEXT = {
  get ready() { return t('mastery.pace.ready'); },
  get on_track() { return t('mastery.pace.onTrack'); },
  get behind() { return t('mastery.pace.behind'); },
  get at_risk() { return t('mastery.pace.atRisk'); },
  get no_date() { return t('mastery.pace.noDate'); },
  get past() { return t('mastery.pace.past'); },
};
