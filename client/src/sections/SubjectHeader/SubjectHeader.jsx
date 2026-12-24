import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { MoreMenu } from '@/components/MoreMenu/MoreMenu';
import { SubjectCover } from '@/components/SubjectCover/SubjectCover';
import { useSubjectColour } from '@/hooks/useSubjects';
import { countdownLabel, countdownTone, formatLongDate } from '@/utils/formatDate';
import { cx } from '@/utils/cx';
import { formatDecimal, useT } from '@/i18n';
import styles from './SubjectHeader.module.scss';

/** The head of a subject. On its first page the picture and the figures; `compact`, above the tools: one line. `actions`: see MoreMenu. */
export function SubjectHeader({ subject, stats, topicCount = 0, actions, compact = false }) {
  const t = useT();
  const colour = useSubjectColour(subject.id);
  const soon = countdownTone(subject.examDate) === 'danger' && styles.soon;
  const menu = <MoreMenu items={actions} label={t('subject.actions')} className={styles.more} />;

  if (compact) {
    return (
      <header className={styles.band} data-subject={colour}>
        <Link to="/dashboard" className={styles.backIcon} aria-label={t('subject.allSubjects')} data-tip={t('subject.allSubjects')}>
          <ArrowLeft aria-hidden="true" />
        </Link>
        <div className={styles.bandText}>
          <h1 className={styles.bandTitle}>{subject.name}</h1>
          {subject.examDate && <span className={cx(styles.countdown, soon)}>{countdownLabel(subject.examDate)}</span>}
        </div>
        {menu}
      </header>
    );
  }

  const best = stats?.bestScore;
  const facts = [
    topicCount > 0 && t('units.topics', { count: topicCount }),
    stats?.questionCount > 0 && t('units.questions', { count: stats.questionCount }),
    typeof best === 'number' && `${t('subject.bestMock')}: ${formatDecimal(best)}/10`,
  ].filter(Boolean);

  return (
    <header className={styles.cover} data-subject={colour}>
      <SubjectCover subjectId={subject.id} place="head" />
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

      {subject.examDate && (
        <div className={styles.label}>
          <strong className={cx(soon)}>{countdownLabel(subject.examDate)}</strong>
          <span>{formatLongDate(subject.examDate)}</span>
        </div>
      )}
      {menu}
    </header>
  );
}
