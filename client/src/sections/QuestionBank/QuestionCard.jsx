import { memo, useId, useMemo, useState } from 'react';
import { Check, ChevronDown, CircleCheck, CircleX, RotateCcw } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { Markdown } from '@/components/Markdown/Markdown';
import { recordAttempt } from '@/services/progress.service';
import { AnswerOptions } from '@/sections/MockExamRunner/AnswerOptions';
import { cx } from '@/utils/cx';
import { SelfCheck } from './SelfCheck';
import { ReadAloudControls } from '@/components/ReadAloud/ReadAloudControls'; // R3-B
import { textSegments } from '@/readAloud/segments';
import readAloudStyles from '@/components/ReadAloud/CardReadAloud.module.scss';
import { useT } from '@/i18n';
import styles from './QuestionBank.module.scss';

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
      <AnswerOptions
        options={question.options}
        name={name}
        legend={t('common.chooseOneAnswer')}
        selected={selected}
        correct={checked ? question.correctOptionIndex : null}
        onSelect={checked ? undefined : setSelected}
      />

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

/** One line of the question list. It opens to the options or the model answer. */
export const QuestionCard = memo(function QuestionCard({ question, number, topicTitle, defaultOpen = false }) {
  const t = useT();
  const bodyId = useId();
  const [open, setOpen] = useState(defaultOpen);
  // Built at the first opening and kept, so a chosen option is still there after closing.
  const [opened, setOpened] = useState(defaultOpen);
  const isMcq = question.type === 'mcq' && question.options?.length > 0;

  const toggle = () => {
    setOpened(true);
    setOpen((value) => !value);
  };

  return (
    <li id={`question-${question.id}`} className={cx(styles.row, open && styles.rowOpen)}>
      <h4 className={styles.rowTitle}>
        <button type="button" className={styles.toggle} aria-expanded={open} aria-controls={bodyId} onClick={toggle}>
          <span className={styles.number}>
            <span className="visually-hidden">{t('questions.short', { number })}</span>
            <span aria-hidden="true">{number}</span>
          </span>
          <span className={styles.prompt}>{question.prompt}</span>
          <ChevronDown className={styles.chevron} aria-hidden="true" />
        </button>
      </h4>
      <p className={styles.facts}>
        <span className={cx(styles.difficulty, styles[`difficulty-${question.difficulty}`])}>{t(`questions.difficulty.${question.difficulty}`)}</span>
        <span>{isMcq ? t('common.multipleChoice') : t('common.openQuestion')}</span>
        {topicTitle && <span>{topicTitle}</span>}
      </p>
      <div id={bodyId} hidden={!open} className={styles.body}>
        {opened && (isMcq ? <McqBody question={question} /> : <OpenBody question={question} />)}
      </div>
    </li>
  );
});
