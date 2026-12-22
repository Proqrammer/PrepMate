import { useCallback } from 'react';
import { ScrollText } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { useFetch } from '@/hooks/useAsync';
import { getCheatSheet } from '@/services/studyAids.service';
import { candidates, DEFAULT_PREFS } from '@/sections/CheatSheet/cheatSheetModel';
import { useT } from '@/i18n';
import styles from './LastDay.module.scss';

const SHOWN = 12;

/** The most important lines of the cheat sheet; the whole sheet is one click away. */
export function ShortSummary({ subjectId }) {
  const t = useT();
  const fetcher = useCallback((signal) => getCheatSheet(subjectId, { signal }), [subjectId]);
  const { data, initialLoading } = useFetch(fetcher);
  const items = data ? candidates(data.topics, DEFAULT_PREFS).filter((item) => item.kind !== 'list').slice(0, SHOWN) : [];
  if (!initialLoading && !items.length) return null;

  return (
    <section className={styles.card} aria-labelledby="last-day-summary" aria-busy={initialLoading}>
      <h2 id="last-day-summary" className={styles.heading}>
        {t('lastDay.summary')}
      </h2>
      {initialLoading && <p className={styles.soft}>{t('cheatSheet.building')}</p>}
      <ul role="list" className={styles.summary}>
        {items.map((item) => (
          <li key={item.id}>
            {item.term && <strong>{item.term}</strong>}
            {item.term && item.text && ': '}
            {item.text}
          </li>
        ))}
      </ul>
      <Button to={`/subjects/${subjectId}/cheatsheet`} variant="secondary" size="sm" icon={ScrollText}>
        {t('lastDay.wholeSummary')}
      </Button>
    </section>
  );
}
