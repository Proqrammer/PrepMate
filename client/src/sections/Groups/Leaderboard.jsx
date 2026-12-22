import { useCallback, useId, useState } from 'react';
import { Trophy } from 'lucide-react';
import { ErrorState } from '@/components/ErrorState/ErrorState';
import { Spinner } from '@/components/Spinner/Spinner';
import { useFetch } from '@/hooks/useAsync';
import { useToast } from '@/hooks/useToast';
import { getLeaderboard, setLeaderboardOptIn } from '@/services/groups.service';
import { getErrorMessage } from '@/utils/errors';
import { formatScore } from '@/utils/score';
import { cx } from '@/utils/cx';
import { useT } from '@/i18n';
import { SettingRow, Switch } from '@/sections/AccountSettings/SettingsCard';
import { PanelHead } from './PanelHead';
import styles from './Groups.module.scss';

/** Weekly leaderboard: only members who opted in are listed (default off). */
export function Leaderboard({ group, onChange }) {
  const t = useT();
  const toast = useToast();
  const fetcher = useCallback((signal) => getLeaderboard(group.id, { signal }), [group.id]);
  const { data, error, initialLoading, reload } = useFetch(fetcher);
  const [pending, setPending] = useState(false);
  const optInId = useId();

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
    <section className={styles.panel} aria-labelledby="leaderboard-title">
      <PanelHead id="leaderboard-title" title={t('leaderboard.title')} text={data && t('leaderboard.summary', { count: data.optedInCount, total: data.memberCount })} />
      <SettingRow inline htmlFor={optInId} label={<span className={styles.optIn}>{t('leaderboard.optIn')}</span>}>
        <Switch id={optInId} checked={group.me.leaderboardOptIn} onChange={toggle} disabled={pending} />
      </SettingRow>
      {(initialLoading || (error && !data)) && (
        <div className={styles.pad}>
          {initialLoading ? <Spinner showLabel label={t('leaderboard.loading')} /> : <ErrorState title={t('leaderboard.failed')} error={error} onRetry={reload} />}
        </div>
      )}
      {data && !data.entries.length && (
        <p className={styles.noEntries}>
          <Trophy aria-hidden="true" /> {t('leaderboard.empty')}
        </p>
      )}
      {data?.entries.length > 0 && (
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
                  <span className={cx(styles.rank, entry.rank <= 3 && entry.practiced > 0 && styles[`rank${entry.rank}`])}>{entry.rank}</span>
                </td>
                <td className={styles.player}>
                  {entry.name}
                  {entry.isYou && ` ${t('leaderboard.you')}`}
                </td>
                <td className={styles.num} data-label={t('leaderboard.practised')}>
                  {entry.practiced}
                </td>
                <td className={styles.num} data-label={t('leaderboard.average')}>
                  {entry.averageScore === null ? '—' : `${formatScore(entry.averageScore)}/10`}
                </td>
                <td className={styles.num} data-label={t('leaderboard.cards')}>
                  {entry.cardsReviewed}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
