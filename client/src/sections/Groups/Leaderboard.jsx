import { useCallback, useState } from 'react';
import { Trophy } from 'lucide-react';
import { Callout } from '@/components/Callout/Callout';
import { ErrorState } from '@/components/ErrorState/ErrorState';
import { Spinner } from '@/components/Spinner/Spinner';
import { useFetch } from '@/hooks/useAsync';
import { useToast } from '@/hooks/useToast';
import { getLeaderboard, setLeaderboardOptIn } from '@/services/groups.service';
import { getErrorMessage } from '@/utils/errors';
import { formatScore } from '@/utils/score';
import { cx } from '@/utils/cx';
import { useT } from '@/i18n';
import styles from './Groups.module.scss';

/** Weekly leaderboard: only members who opted in are listed (default off). */
export function Leaderboard({ group, onChange }) {
  const t = useT();
  const toast = useToast();
  const fetcher = useCallback((signal) => getLeaderboard(group.id, { signal }), [group.id]);
  const { data, error, initialLoading, reload } = useFetch(fetcher);
  const [pending, setPending] = useState(false);

  const toggle = async (event) => {
    const value = event.target.checked;
    setPending(true);
    try {
      onChange(await setLeaderboardOptIn(group.id, value));
      reload();
      toast.success(value ? t('leaderboard.optedIn') : t('leaderboard.optedOut'));
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setPending(false);
    }
  };

  return (
    <section className={styles.stack} aria-labelledby="leaderboard-title">
      <h2 id="leaderboard-title" className={styles.sectionTitle}>
        {t('leaderboard.title')}
      </h2>
      <label className={styles.checkbox}>
        <input type="checkbox" checked={group.me.leaderboardOptIn} onChange={toggle} disabled={pending} />
        <span>
          {t('leaderboard.optIn')}
        </span>
      </label>
      {initialLoading && <Spinner showLabel label={t('leaderboard.loading')} />}
      {error && !data && <ErrorState title={t('leaderboard.failed')} error={error} onRetry={reload} />}
      {data && !data.entries.length && (
        <Callout tone="info" icon={Trophy}>
          {t('leaderboard.empty')}
        </Callout>
      )}
      {data?.entries.length > 0 && (
        <div className={cx(styles.card, styles.tableWrap)}>
          <table className={styles.table}>
            <caption className="visually-hidden">{t('leaderboard.caption')}</caption>
            <thead>
              <tr>
                <th scope="col">{t('leaderboard.rank')}</th>
                <th scope="col">{t('leaderboard.member')}</th>
                <th scope="col" className={styles.num}>
                  {t('leaderboard.practised')}
                </th>
                <th scope="col" className={styles.num}>
                  {t('leaderboard.average')}
                </th>
                <th scope="col" className={styles.num}>
                  {t('leaderboard.cards')}
                </th>
              </tr>
            </thead>
            <tbody>
              {data.entries.map((entry) => (
                <tr key={entry.userId} className={cx(entry.isYou && styles.you)}>
                  <td>
                    <span className={cx(styles.rank, entry.rank === 1 && entry.practiced > 0 && styles.rankTop)}>{entry.rank}</span>
                  </td>
                  <td>
                    {entry.name}
                    {entry.isYou && ` ${t('leaderboard.you')}`}
                  </td>
                  <td className={styles.num}>{entry.practiced}</td>
                  <td className={styles.num}>{entry.averageScore === null ? '—' : `${formatScore(entry.averageScore)}/10`}</td>
                  <td className={styles.num}>{entry.cardsReviewed}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data && (
        <p className={styles.muted}>
          {t('leaderboard.summary', { count: data.optedInCount, total: data.memberCount })}
        </p>
      )}
    </section>
  );
}
