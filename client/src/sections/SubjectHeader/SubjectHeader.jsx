import { Link } from 'react-router-dom';
import { Archive, ArchiveRestore, ArrowLeft, CalendarPlus, Pencil, Trash2 } from 'lucide-react';
import { CoverPicture, SubjectCover } from '@/components/SubjectCover/SubjectCover';
import { Button } from '@/components/Button/Button';
import { useSubjectColour } from '@/hooks/useSubjects';
import { countdownLabel, countdownTone, formatLongDate } from '@/utils/formatDate';
import { cx } from '@/utils/cx';
import { formatDecimal, useT } from '@/i18n';
import styles from './SubjectHeader.module.scss';

/** The head of a subject: name, what is inside, the exam date. `compact`: smaller, above the study tools. */
export function SubjectHeader({ subject, stats, topicCount = 0, onEdit, onArchive, archiving = false, onDelete, extraActions = null, compact = false }) {
  const t = useT();
  const colour = useSubjectColour(subject.id);
  const best = stats?.bestScore;
  const facts = [
    topicCount > 0 && t('units.topics', { count: topicCount }),
    stats?.questionCount > 0 && t('units.questions', { count: stats.questionCount }),
    typeof best === 'number' && `${t('subject.bestMock')}: ${formatDecimal(best)}/10`,
  ].filter(Boolean);

  return (
    <header className={cx(styles.cover, compact && styles.compact)} data-subject={colour}>
      {compact ? <CoverPicture place="head" /> : <SubjectCover subjectId={subject.id} place="head" />}
      <div className={styles.titles}>
        <Link to="/dashboard" className={styles.back}>
          <ArrowLeft aria-hidden="true" />
          {t('subject.allSubjects')}
        </Link>
        <h1 className={styles.title}>{subject.name}</h1>
        {subject.description && <p className={styles.description}>{subject.description}</p>}
        {facts.length > 0 && (
          <p className={styles.facts}>
            {facts.map((fact) => (
              <span key={fact}>{fact}</span>
            ))}
          </p>
        )}
      </div>

      <div className={cx(styles.label, !subject.examDate && styles.noDate)}>
        {subject.examDate ? (
          <>
            <strong className={cx(countdownTone(subject.examDate) === 'danger' && styles.soon)}>{countdownLabel(subject.examDate)}</strong>
            <span>{formatLongDate(subject.examDate)}</span>
          </>
        ) : (
          <button type="button" className={styles.setDate} onClick={onEdit}>
            <CalendarPlus aria-hidden="true" />
            {t('examDates.enter')}
          </button>
        )}
      </div>

      <div className={styles.actions}>
        {extraActions}
        <span className={styles.manage}>
          <Button variant="secondary" size="sm" icon={Pencil} onClick={onEdit}>
            {t('common.edit')}
          </Button>
          {onArchive && (
            <Button
              variant="secondary"
              size="sm"
              icon={subject.archived ? ArchiveRestore : Archive}
              loading={archiving}
              onClick={onArchive}
            >
              {subject.archived ? t('subject.restore') : t('subject.archive')}
            </Button>
          )}
          <Button variant="secondary" size="sm" icon={Trash2} onClick={onDelete}>
            {t('common.delete')}
          </Button>
        </span>
      </div>
    </header>
  );
}
