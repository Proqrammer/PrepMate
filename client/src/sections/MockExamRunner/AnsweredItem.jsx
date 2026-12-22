import { CircleCheck, CircleX } from 'lucide-react';
import { Markdown } from '@/components/Markdown/Markdown';
import { scoreTone, formatScore } from '@/utils/score';
import { cx } from '@/utils/cx';
import { useT } from '@/i18n';
import styles from './MockExamRunner.module.scss';

const LETTERS = 'ABCDEF';

/** Graded view of one mock exam item: the student's answer, score, feedback and model answer. */
export function AnsweredItem({ item }) {
  const t = useT();
  const isMcq = item.type === 'mcq';
  const tone = scoreTone(item.score);

  return (
    <div className={styles.graded}>
      {isMcq ? (
        <ul className={styles.options} role="list" aria-label={t('flashcards.answerOptions')}>
          {item.options.map((option, index) => {
            const correct = index === item.correctOptionIndex;
            const picked = index === item.selectedOptionIndex;
            return (
              <li
                key={`${index}-${option}`}
                className={cx(styles.option, styles.optionStatic, correct && styles.optionCorrect, picked && !correct && styles.optionWrong)}
              >
                <span className={styles.letter} aria-hidden="true">
                  {LETTERS[index]}
                </span>
                <span className={styles.optionText}>{option}</span>
                {picked && <span className={styles.pickedTag}>{t('common.yourAnswer')}</span>}
                {correct && <CircleCheck className={styles.optionIcon} aria-label={t('common.correctAnswer')} />}
                {picked && !correct && <CircleX className={styles.optionIcon} aria-label={t('mock.run.incorrect')} />}
              </li>
            );
          })}
        </ul>
      ) : (
        <div className={styles.yourAnswer}>
          <p className={styles.blockLabel}>{t('common.yourAnswer')}</p>
          <p className={styles.answerText}>{item.answer?.trim() ? item.answer : t('mock.run.noAnswer')}</p>
        </div>
      )}

      <div className={cx(styles.scoreCard, styles[tone])}>
        <p className={styles.scoreValue}>
          <span className="visually-hidden">{t('mock.scoreOutOf', { score: formatScore(item.score) })}</span>
          <span aria-hidden="true">
            {formatScore(item.score)}
            <small>/10</small>
          </span>
        </p>
        <div className={styles.feedbackBody}>
          {item.feedback && <p className={styles.feedback}>{item.feedback}</p>}
        </div>
      </div>

      {item.modelAnswer && (
        <div className={styles.block}>
          <p className={styles.blockLabel}>{t('common.modelAnswer')}</p>
          <Markdown size="sm">{item.modelAnswer}</Markdown>
        </div>
      )}
      {item.explanation && (
        <div className={styles.block}>
          <p className={styles.blockLabel}>{t('common.explanation')}</p>
          <Markdown size="sm">{item.explanation}</Markdown>
        </div>
      )}
    </div>
  );
}
