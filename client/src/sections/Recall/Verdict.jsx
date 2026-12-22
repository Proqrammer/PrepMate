import { cx } from '@/utils/cx';
import { useT } from '@/i18n';
import styles from './Recall.module.scss';

const MAX_MARKS = 12;

/** The foot of the sheet: how many ideas were in the answer and when the question returns. `children`: the buttons. */
export function Verdict({ ticked, total, returns, children }) {
  const t = useT();
  return (
    <footer className={styles.verdict}>
      {total > 0 && (
        <p className={styles.mark} aria-hidden="true">
          {ticked}
          <span>/{total}</span>
        </p>
      )}
      <div className={styles.verdictText} role="status">
        {total > 0 && (
          <>
            <p className={styles.verdictTitle}>{t('recall.compare.ideas', { ticked, count: total })}</p>
            <p>{t('recall.compare.comesBack', { when: returns })}</p>
            {total <= MAX_MARKS && (
              <span className={styles.ticks} aria-hidden="true">
                {Array.from({ length: total }, (_, index) => (
                  <span key={index} className={cx(index < ticked && styles.tickOn)} />
                ))}
              </span>
            )}
          </>
        )}
      </div>
      <div className={styles.verdictActions}>{children}</div>
    </footer>
  );
}
