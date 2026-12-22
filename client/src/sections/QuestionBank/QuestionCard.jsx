import { memo, useId, useMemo, useState } from 'react';
import { Check, ChevronDown, CircleCheck, CircleX, RotateCcw } from 'lucide-react';
import { Badge } from '@/components/Badge/Badge';
import { Button } from '@/components/Button/Button';
import { Markdown } from '@/components/Markdown/Markdown';
import { recordAttempt } from '@/services/progress.service';
import { cx } from '@/utils/cx';
import { SelfCheck } from './SelfCheck';
import { ReadAloudControls } from '@/components/ReadAloud/ReadAloudControls'; // R3-B
import { textSegments } from '@/readAloud/segments';
import readAloudStyles from '@/components/ReadAloud/CardReadAloud.module.scss';
import { useT } from '@/i18n';
import styles from './QuestionBank.module.scss';

const LIKELIHOOD_TONE = { high: 'accent', medium: 'primary', low: 'neutral' };
const DIFFICULTY_TONE = { easy: 'success', medium: 'warning', hard: 'danger' };
const LETTERS = 'ABCDEF';

function Answer({ question }) {
  const t = useT();
  // R3-B: read the model answer (and explanation) aloud.
  const speechSegments = useMemo(
    () => [...textSegments(t('common.modelAnswer'), question.modelAnswer, 'answer'), ...textSegments(t('common.explanation'), question.explanation, 'explanation')],
    [question.modelAnswer, question.explanation, t],
  );
  return (
    <div className={styles.answer}>
      {question.modelAnswer && (
        <div>
          <div className={readAloudStyles.labelRow}>
            <p className={styles.answerLabel}>{t('common.modelAnswer')}</p>
            <ReadAloudControls id={`answer:${question.id}`} segments={speechSegments} variant="compact" label={t('readAloud.listen')} title={t('common.modelAnswer')} />
          </div>
          <Markdown size="sm">{question.modelAnswer}</Markdown>
        </div>
      )}
      {question.explanation && (
        <div>
          <p className={styles.answerLabel}>{t('common.explanation')}</p>
          <Markdown size="sm">{question.explanation}</Markdown>
        </div>
      )}
    </div>
  );
}

function McqBody({ question }) {
  const t = useT();
  const name = useId();
  const [selected, setSelected] = useState(null);
  const [checked, setChecked] = useState(false);
  const correct = checked && selected === question.correctOptionIndex;

  return (
    <>
      <fieldset className={styles.options} disabled={checked}>
        <legend className="visually-hidden">{t('common.chooseOneAnswer')}</legend>
        {question.options.map((option, index) => {
          const isCorrect = checked && index === question.correctOptionIndex;
          const isWrongPick = checked && index === selected && !isCorrect;
          return (
            <label
              key={`${index}-${option}`}
              className={cx(
                styles.option,
                selected === index && styles.optionSelected,
                isCorrect && styles.optionCorrect,
                isWrongPick && styles.optionWrong,
              )}
            >
              <input
                type="radio"
                name={name}
                value={index}
                checked={selected === index}
                onChange={() => setSelected(index)}
                className={styles.radio}
              />
              <span className={styles.letter} aria-hidden="true">
                {LETTERS[index]}
              </span>
              <span className={styles.optionText}>{option}</span>
              {isCorrect && <CircleCheck className={styles.optionIcon} aria-label={t('common.correctAnswer')} />}
              {isWrongPick && <CircleX className={styles.optionIcon} aria-label={t('questions.yourAnswerIncorrect')} />}
            </label>
          );
        })}
      </fieldset>

      {checked ? (
        <div className={styles.result} aria-live="polite">
          <p className={correct ? styles.correct : styles.incorrect}>
            {correct ? (
              <>
                <CircleCheck aria-hidden="true" /> {t('questions.correct')}
              </>
            ) : (
              <>
                <CircleX aria-hidden="true" /> {t('questions.notQuite', { letter: LETTERS[question.correctOptionIndex] })}
              </>
            )}
          </p>
          <Answer question={question} />
          <Button
            variant="ghost"
            size="sm"
            icon={RotateCcw}
            onClick={() => {
              setChecked(false);
              setSelected(null);
            }}
          >
            {t('common.tryAgain')}
          </Button>
        </div>
      ) : (
        <div className={styles.actions}>
          <Button
            size="sm"
            icon={Check}
            onClick={() => {
              setChecked(true);
              // Counts towards topic mastery; a failed save never blocks practising.
              recordAttempt(question.id, { selectedOptionIndex: selected }).catch(() => {});
            }}
            disabled={selected === null}
          >
            {t('common.checkAnswer')}
          </Button>
        </div>
      )}
    </>
  );
}

function OpenBody({ question }) {
  const t = useT();
  const panelId = useId();
  const [open, setOpen] = useState(false);
  return (
    <>
      <div className={styles.actions}>
        <Button
          variant="secondary"
          size="sm"
          iconRight={ChevronDown}
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((value) => !value)}
          className={cx(styles.reveal, open && styles.revealOpen)}
        >
          {open ? t('questions.hideAnswer') : t('questions.showAnswer')}
        </Button>
      </div>
      <div id={panelId} hidden={!open}>
        {open && (
          <>
            <Answer question={question} />
            <SelfCheck questionId={question.id} />
          </>
        )}
      </div>
    </>
  );
}

export const QuestionCard = memo(function QuestionCard({ question, number, topicTitle }) {
  const t = useT();
  const isMcq = question.type === 'mcq' && question.options?.length > 0;
  return (
    <li id={`question-${question.id}`} className={styles.card}>
      <div className={styles.cardMeta}>
        <span className={styles.number}>{t('questions.short', { number })}</span>
        <Badge tone={LIKELIHOOD_TONE[question.likelihood]} size="sm">
          {t(`questions.likelihood.${question.likelihood}`)}
        </Badge>
        <Badge tone={DIFFICULTY_TONE[question.difficulty]} size="sm">
          {t(`questions.difficulty.${question.difficulty}`)}
        </Badge>
        <Badge tone="neutral" size="sm">
          {isMcq ? t('common.multipleChoice') : t('common.openQuestion')}
        </Badge>
      </div>
      <p className={styles.prompt}>{question.prompt}</p>
      {topicTitle && <p className={styles.topic}>{topicTitle}</p>}
      {isMcq ? <McqBody question={question} /> : <OpenBody question={question} />}
    </li>
  );
});
