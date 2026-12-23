import { Check, X } from 'lucide-react';
import { cx } from '@/utils/cx';
import { formatNumber, t, useT } from '@/i18n';
import styles from './QuizRoom.module.scss';

/** Ranked scoreboard. `showLast` adds the points of the question just revealed. */
export function Scoreboard({ rows, youId, showLast = false, limit, title = t('quiz.scoreboard') }) {
  const t = useT();
  const shown = limit ? rows.slice(0, limit) : rows;
  const you = rows.find((r) => r.userId === youId);
  const youHidden = you && !shown.includes(you);
  const row = (r) => (
    <li key={r.userId} className={cx(styles.scoreRow, r.userId === youId && styles.scoreYou)}>
      <span className={cx(styles.scoreRank, r.rank <= 3 && styles[`rank${r.rank}`])}>{r.rank}</span>
      <span className={styles.scoreName}>
        {r.name}
        {r.userId === youId && ` ${t('leaderboard.you')}`}
      </span>
      {showLast && r.lastCorrect !== null && (
        <span className={cx(styles.lastPoints, r.lastCorrect ? styles.gain : styles.miss)}>
          {r.lastCorrect ? <Check aria-hidden="true" /> : <X aria-hidden="true" />}
          {r.lastCorrect ? `+${formatNumber(r.lastPoints)}` : '0'}
          <span className="visually-hidden">{' '}{r.lastCorrect ? t('quiz.wasCorrect') : t('quiz.wasWrong')}</span>
        </span>
      )}
      {showLast && r.lastCorrect === null && <span className={cx(styles.lastPoints, styles.miss)}>{t('quiz.noAnswer')}</span>}
      <span className={styles.scoreValue}>{formatNumber(r.score)}</span>
    </li>
  );
  return (
    <section className={styles.scoreboard} aria-label={title}>
      <h2 className={styles.boardTitle}>{title}</h2>
      <ol className={styles.scoreList}>
        {shown.map(row)}
        {youHidden && (
          <>
            <li className={styles.scoreGap} aria-hidden="true">
              …
            </li>
            {row(you)}
          </>
        )}
      </ol>
    </section>
  );
}
