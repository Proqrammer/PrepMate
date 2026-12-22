import { Link } from 'react-router-dom';
import { ArrowLeft, CalendarDays, Pencil, Trash2, Trophy } from 'lucide-react';
import { Badge } from '@/components/Badge/Badge';
import { Button } from '@/components/Button/Button';
import { countdownLabel, countdownTone, formatLongDate } from '@/utils/formatDate';
import { formatDecimal, useT } from '@/i18n';
import styles from './SubjectHeader.module.scss';

const TONE_TO_BADGE = { danger: 'danger', warning: 'warning', info: 'primary', neutral: 'neutral' };

export function SubjectHeader({ subject, stats, onEdit, onDelete, extraActions = null }) {
  const t = useT();
  const tone = countdownTone(subject.examDate);
  const best = stats?.bestScore;

  return (
    <header className={styles.header}>
      <Link to="/dashboard" className={styles.back}>
        <ArrowLeft aria-hidden="true" />
        {t('subject.allSubjects')}
      </Link>

      <div className={styles.top}>
        <div className={styles.titles}>
          <h1 className={styles.title}>{subject.name}</h1>
          {subject.description && <p className={styles.description}>{subject.description}</p>}
          <div className={styles.meta}>
            <Badge tone={TONE_TO_BADGE[tone]} icon={CalendarDays}>
              {countdownLabel(subject.examDate)}
            </Badge>
            {subject.examDate && <span className={styles.metaItem}>{formatLongDate(subject.examDate)}</span>}
            {typeof best === 'number' && (
              <span className={styles.metaItem}>
                <Trophy aria-hidden="true" />
                {t('subject.bestMock')}: {formatDecimal(best)}/10
              </span>
            )}
          </div>
        </div>
        <div className={styles.actions}>
          {/* R3-A: e.g. the cheat sheet button */}
          {extraActions}
          <Button variant="secondary" size="sm" icon={Pencil} onClick={onEdit}>
            {t('common.edit')}
          </Button>
          <Button variant="dangerGhost" size="sm" icon={Trash2} onClick={onDelete}>
            {t('common.delete')}
          </Button>
        </div>
      </div>
    </header>
  );
}
