import { memo } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Image as ImageIcon } from 'lucide-react';
import { SubjectCover } from '@/components/SubjectCover/SubjectCover';
import { ProgressBar } from '@/components/ProgressBar/ProgressBar';
import { useSubjectColour } from '@/hooks/useSubjects';
import { countdownLabel, countdownTone, formatDate } from '@/utils/formatDate';
import { PACE_TEXT } from '@/utils/mastery';
import { cx } from '@/utils/cx';
import { formatPercent, t, useT } from '@/i18n';
import { serverText } from '@/i18n/serverText';
import { ReadinessBones } from './SubjectListSkeleton';
import styles from './SubjectList.module.scss';

function nextStep(subject, progress) {
  if (!subject.topicCount) return subject.materialCount ? t('subject.uploadedStatus') : t('subject.nextStepStatus');
  if (progress?.nextStep) return serverText(progress.nextStep.title);
  return PACE_TEXT[progress?.pace] ?? t('subject.packReadyStatus');
}

/** One subject: its picture with the exam date, below it the name, what is inside, readiness and the next step. `pending`: these two are on their way. */
export const SubjectCard = memo(function SubjectCard({ subject, progress, pending, onChangePicture }) {
  const t = useT();
  const colour = useSubjectColour(subject.id);
  const ready = (subject.topicCount ?? 0) > 0;

  return (
    <li className={styles.card} data-subject={colour}>
      <div className={styles.cover}>
        <SubjectCover subjectId={subject.id} place="card" />
        {subject.examDate && (
          <p className={styles.exam}>
            <strong className={cx(countdownTone(subject.examDate) === 'danger' && styles.soon)}>{countdownLabel(subject.examDate)}</strong>
            <span>{formatDate(subject.examDate)}</span>
          </p>
        )}
      </div>

      <div className={styles.inside}>
        <h2 className={styles.cardTitle}>
          <Link to={`/subjects/${subject.id}`} className={styles.cardLink}>
            {subject.name}
          </Link>
        </h2>
        {ready && (
          <p className={styles.facts}>
            <span>{t('units.topics', { count: subject.topicCount })}</span>
            <span>{t('units.questions', { count: subject.questionCount ?? 0 })}</span>
          </p>
        )}

        {ready && progress && (
          <div className={styles.readiness}>
            <ProgressBar
              value={progress.readiness}
              max={100}
              size="sm"
              label={t('progress.readiness.label')}
              valueText={formatPercent(progress.readiness / 100)}
            />
            <span className={styles.percent} aria-hidden="true">
              {formatPercent(progress.readiness / 100)}
            </span>
          </div>
        )}

        {ready && pending ? (
          <ReadinessBones />
        ) : (
          <p className={styles.next}>
            <span>{nextStep(subject, progress)}</span>
            <ArrowRight aria-hidden="true" />
          </p>
        )}
      </div>

      <button type="button" className={styles.changePicture} onClick={() => onChangePicture(subject)} aria-label={t('covers.changeOf', { name: subject.name })} data-tip={t('covers.change')}>
        <ImageIcon aria-hidden="true" />
      </button>
    </li>
  );
});
