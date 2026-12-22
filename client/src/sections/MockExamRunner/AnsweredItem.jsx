import { Markdown } from '@/components/Markdown/Markdown';
import { scoreTone, formatScore } from '@/utils/score';
import { cx } from '@/utils/cx';
import { useT } from '@/i18n';
import { AnswerOptions } from './AnswerOptions';
import styles from './AnsweredItem.module.scss';

/** Graded view of one mock exam item: the student's answer, score, feedback and model answer. */
export function AnsweredItem({ item }) {
  const t = useT();
  return (
    <div className={styles.graded}>
      <div className={cx(styles.score, styles[scoreTone(item.score)])}>
        <p className={styles.value}>
          <span className="visually-hidden">{t('mock.scoreOutOf', { score: formatScore(item.score) })}</span>
          <span aria-hidden="true">
            {formatScore(item.score)}
            <small>/10</small>
          </span>
        </p>
        {item.feedback && <p className={styles.feedback}>{item.feedback}</p>}
      </div>

      {item.type === 'mcq' ? (
        <AnswerOptions options={item.options} selected={item.selectedOptionIndex} correct={item.correctOptionIndex} />
      ) : (
        <div>
          <p className={styles.label}>{t('common.yourAnswer')}</p>
          <p className={styles.answer}>{item.answer?.trim() ? item.answer : t('mock.run.noAnswer')}</p>
        </div>
      )}

      {item.modelAnswer && (
        <div>
          <p className={styles.label}>{t('common.modelAnswer')}</p>
          <Markdown size="sm">{item.modelAnswer}</Markdown>
        </div>
      )}
      {item.explanation && (
        <div>
          <p className={styles.label}>{t('common.explanation')}</p>
          <Markdown size="sm">{item.explanation}</Markdown>
        </div>
      )}
    </div>
  );
}
