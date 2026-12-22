import { Link } from 'react-router-dom';
import { BookCopy, Play, UserRound } from 'lucide-react';
import { Badge } from '@/components/Badge/Badge';
import { Button } from '@/components/Button/Button';
import { EmptyState } from '@/components/EmptyState/EmptyState';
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
      <EmptyState
        compact
        icon={BookCopy}
        title={t('sharedSet.listEmptyTitle')}
        description={t('sharedSet.listEmptyText')}
        action={<Button onClick={onShare}>{t('group.shareQuestions')}</Button>}
      />
    );
  }
  return (
    <ul className={styles.list}>
      {sets.map((set) => (
        <li key={set.id} className={styles.card}>
          <div className={styles.spread}>
            <h3 className={styles.cardTitle}>
              <Link to={`/groups/${groupId}/sets/${set.id}`}>{set.title}</Link>
            </h3>
            {set.myAttempts?.best !== null && set.myAttempts?.best !== undefined && (
              <Badge tone={scoreTone(set.myAttempts.best)}>{t('sharedSet.yourBest', { score: formatScore(set.myAttempts.best) })}</Badge>
            )}
          </div>
          {set.description && <p className={styles.muted}>{set.description}</p>}
          <p className={styles.meta}>
            <span>{setCountsLabel(set.counts)}</span>
            <span>
              <UserRound aria-hidden="true" /> {set.sharedByYou ? t('sharedSet.sharedByYou', { date: formatDate(set.createdAt) }) : t('sharedSet.sharedBy', { name: set.sharedBy.name, date: formatDate(set.createdAt) })}
            </span>
            {set.sourceSubjectName && <span>{t('sharedSet.fromSubject', { subject: set.sourceSubjectName })}</span>}
          </p>
          <div className={styles.row}>
            <Button size="sm" icon={Play} to={`/groups/${groupId}/sets/${set.id}`}>
              {t('common.open')}
            </Button>
          </div>
        </li>
      ))}
    </ul>
  );
}
