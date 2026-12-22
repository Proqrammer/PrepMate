import { Link } from 'react-router-dom';
import { BookCopy, Play, Plus, UserRound } from 'lucide-react';
import { Badge } from '@/components/Badge/Badge';
import { Button } from '@/components/Button/Button';
import { formatDate } from '@/utils/formatDate';
import { setCountsLabel } from '@/utils/groups';
import { formatScore, scoreTone } from '@/utils/score';
import { useT } from '@/i18n';
import styles from './Groups.module.scss';

/** Shared question sets of a group. */
export function SetList({ groupId, sets, onShare }) {
  const t = useT();
  if (!sets.length) {
    return (
      <div className={styles.empty}>
        <h3>{t('sharedSet.listEmptyTitle')}</h3>
        <p>{t('sharedSet.listEmptyText')}</p>
        <Button icon={Plus} onClick={onShare}>
          {t('group.shareQuestions')}
        </Button>
      </div>
    );
  }
  return (
    <ul className={styles.rows}>
      {sets.map((set) => (
        <li key={set.id} className={styles.row}>
          <span className={styles.rowIcon} aria-hidden="true">
            <BookCopy />
          </span>
          <div className={styles.rowText}>
            <h3 className={styles.rowTitle}>
              <Link to={`/groups/${groupId}/sets/${set.id}`}>{set.title}</Link>
            </h3>
            {set.description && <p className={styles.muted}>{set.description}</p>}
            <p className={styles.meta}>
              <span>{setCountsLabel(set.counts)}</span>
              <span>
                <UserRound aria-hidden="true" /> {set.sharedByYou ? t('sharedSet.sharedByYou', { date: formatDate(set.createdAt) }) : t('sharedSet.sharedBy', { name: set.sharedBy.name, date: formatDate(set.createdAt) })}
              </span>
              {set.sourceSubjectName && <span>{t('sharedSet.fromSubject', { subject: set.sourceSubjectName })}</span>}
            </p>
          </div>
          <div className={styles.rowEnd}>
            {set.myAttempts?.best !== null && set.myAttempts?.best !== undefined && (
              <Badge tone={scoreTone(set.myAttempts.best)}>{t('sharedSet.yourBest', { score: formatScore(set.myAttempts.best) })}</Badge>
            )}
            <Button variant="secondary" icon={Play} to={`/groups/${groupId}/sets/${set.id}`}>
              {t('common.open')}
            </Button>
          </div>
        </li>
      ))}
    </ul>
  );
}
