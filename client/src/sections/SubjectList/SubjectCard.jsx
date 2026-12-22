import { memo } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CalendarDays } from 'lucide-react';
import { Badge } from '@/components/Badge/Badge';
import { ProgressBar } from '@/components/ProgressBar/ProgressBar';
import { countdownLabel, countdownTone, formatDate } from '@/utils/formatDate';
import { PACE_TEXT } from '@/utils/mastery';
import { formatPercent, t, useT } from '@/i18n';
import { serverText } from '@/i18n/serverText';
import styles from './SubjectList.module.scss';

const TONE_TO_BADGE = { danger: 'danger', warning: 'warning', info: 'primary', neutral: 'neutral' };

function nextStep(subject, progress) {
  if (!subject.topicCount) return subject.materialCount ? t('subject.uploadedStatus') : t('subject.nextStepStatus');
  if (progress?.nextStep) return serverText(progress.nextStep.title);
  return PACE_TEXT[progress?.pace] ?? t('subject.packReadyStatus');
}

/** One subject: name, exam, what is in it, how ready the student is and the next step. */
export const SubjectCard = memo(function SubjectCard({ subject, progress }) {
  const t = useT();
  const ready = (subject.topicCount ?? 0) > 0;

  return (
    <li className={styles.card}>
      <h2 className={styles.cardTitle}>
        <Link to={`/subjects/${subject.id}`} className={styles.cardLink}>
          {subject.name}
        </Link>
      </h2>

      {subject.examDate && (
        <p className={styles.exam}>
          <Badge tone={TONE_TO_BADGE[countdownTone(subject.examDate)]} icon={CalendarDays}>
            {countdownLabel(subject.examDate)}
          </Badge>
          {formatDate(subject.examDate)}
        </p>
      )}

      {ready && (
        <p className={styles.facts}>
          {t('units.topics', { count: subject.topicCount })} · {t('units.questions', { count: subject.questionCount ?? 0 })}
        </p>
      )}

      {ready && progress && (
        <div className={styles.readiness}>
          <ProgressBar
            value={progress.readiness}
            max={100}
            tone="accent"
            size="sm"
            label={t('progress.readiness.label')}
            valueText={formatPercent(progress.readiness / 100)}
          />
          <span className={styles.percent} aria-hidden="true">
            {formatPercent(progress.readiness / 100)}
          </span>
        </div>
      )}

      <p className={styles.next}>
        <span>{nextStep(subject, progress)}</span>
        <ArrowRight aria-hidden="true" />
      </p>
    </li>
  );
});
