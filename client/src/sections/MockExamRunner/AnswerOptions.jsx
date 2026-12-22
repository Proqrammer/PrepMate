import { Check, X } from 'lucide-react';
import { cx } from '@/utils/cx';
import { useT } from '@/i18n';
import styles from './AnswerOptions.module.scss';

const LETTERS = 'ABCDEFGH';

/**
 * The options of a multiple-choice question. With `onSelect`: radio buttons. Without it: the checked
 * answer, where `correct` is the index of the right option (null = not known).
 */
export function AnswerOptions({ options, name, legend, selected = null, correct = null, onSelect, disabled = false }) {
  const t = useT();

  if (!onSelect) {
    return (
      <ul className={styles.options} role="list" aria-label={t('flashcards.answerOptions')}>
        {options.map((option, index) => {
          const isCorrect = index === correct;
          const picked = index === selected;
          const isWrong = picked && !isCorrect && correct !== null;
          return (
            <li key={`${index}-${option}`} className={cx(styles.option, picked && styles.selected, isCorrect && styles.correct, isWrong && styles.wrong)}>
              <span className={styles.letter} aria-hidden="true">
                {isCorrect ? <Check /> : isWrong ? <X /> : LETTERS[index]}
              </span>
              <span className={styles.text}>{option}</span>
              {(picked || isCorrect) && (
                <span className={styles.note}>
                  {isWrong && <span className="visually-hidden">{t('mock.run.incorrect')}. </span>}
                  {isCorrect ? t('common.correctAnswer') : t('common.yourAnswer')}
                </span>
              )}
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <fieldset className={styles.options} disabled={disabled}>
      <legend className="visually-hidden">{legend}</legend>
      {options.map((option, index) => (
        <label key={`${index}-${option}`} className={cx(styles.option, styles.choice, selected === index && styles.selected)}>
          <input type="radio" name={name} value={index} checked={selected === index} onChange={() => onSelect(index)} className={styles.radio} />
          <span className={styles.letter} aria-hidden="true">
            {LETTERS[index]}
          </span>
          <span className={styles.text}>{option}</span>
        </label>
      ))}
    </fieldset>
  );
}
