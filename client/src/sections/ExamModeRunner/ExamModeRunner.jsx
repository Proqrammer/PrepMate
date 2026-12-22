import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Send } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { Callout } from '@/components/Callout/Callout';
import { ConfirmDialog } from '@/components/ConfirmDialog/ConfirmDialog';
import { Input } from '@/components/Input/Input';
import { Spinner } from '@/components/Spinner/Spinner';
import { useToast } from '@/hooks/useToast';
import { finishMockExam, getMockExam, saveExamAnswer } from '@/services/mockExams.service';
import { getErrorCode, getErrorMessage } from '@/utils/errors';
import { cx } from '@/utils/cx';
import { Countdown } from './Countdown';
import { useT } from '@/i18n';
import styles from './ExamModeRunner.module.scss';

const LETTERS = 'ABCDEF';
const MAX_ANSWER_LENGTH = 10000;
const AUTOSAVE_MS = 1500;

const initialDrafts = (items) =>
  Object.fromEntries(
    items.map((item, index) => [index, { selectedOptionIndex: item.selectedOptionIndex ?? null, answer: item.answer ?? '' }]),
  );

/**
 * Timed exam simulation: answers are saved (not graded) and can be changed until submission;
 * no feedback until the end; submitted automatically when the server deadline is reached.
 */
export function ExamModeRunner({ mockExam, onUpdate, onFinished }) {
  const t = useT();
  const toast = useToast();
  const radioName = useId();
  const items = mockExam.items;
  const [current, setCurrent] = useState(() => {
    const first = items.findIndex((item) => !item.savedAt);
    return first === -1 ? 0 : first;
  });
  const [drafts, setDrafts] = useState(() => initialDrafts(items));
  // index -> 'saving' | 'saved' | 'error'
  const [status, setStatus] = useState(() =>
    Object.fromEntries(items.map((item, index) => [index, item.savedAt ? 'saved' : null])),
  );
  const [confirmSubmit, setConfirmSubmit] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [timeUp, setTimeUp] = useState(false);
  const finishedRef = useRef(false);
  const timers = useRef({});
  const lastSaved = useRef(Object.fromEntries(items.map((item, index) => [index, item.answer ?? ''])));

  // Server clock offset, so the countdown matches the server's deadline even if the device clock is off.
  const [offsetMs] = useState(() => (mockExam.serverNow ? new Date(mockExam.serverNow).getTime() - Date.now() : 0));
  const deadline = new Date(mockExam.deadline).getTime();

  const item = items[current];
  const draft = drafts[current];
  const savedCount = Object.values(status).filter((value) => value === 'saved').length;
  const unanswered = items.length - savedCount;

  const goFinished = useCallback(
    async (latest) => {
      if (finishedRef.current) return;
      finishedRef.current = true;
      Object.values(timers.current).forEach((id) => window.clearTimeout(id));
      onUpdate(latest);
      onFinished();
    },
    [onFinished, onUpdate],
  );

  const handleClosed = useCallback(
    async (error) => {
      const code = getErrorCode(error);
      if (code === 'TIME_UP' || code === 'MOCK_EXAM_COMPLETED') {
        const latest = await getMockExam(mockExam.id).catch(() => null);
        if (latest?.status === 'completed') {
          if (code === 'TIME_UP') toast.info(t('exam.timeUpToast'));
          goFinished(latest);
          return true;
        }
      }
      return false;
    },
    [goFinished, mockExam.id, toast, t],
  );

  const save = useCallback(
    async (index, payload) => {
      setStatus((all) => ({ ...all, [index]: 'saving' }));
      try {
        const result = await saveExamAnswer(mockExam.id, { index, ...payload });
        if (typeof payload.answer === 'string') lastSaved.current[index] = payload.answer;
        setStatus((all) => ({ ...all, [index]: result.item.savedAt ? 'saved' : null }));
      } catch (error) {
        if (await handleClosed(error)) return;
        setStatus((all) => ({ ...all, [index]: 'error' }));
        toast.error(getErrorMessage(error, t('exam.answerNotSaved')));
      }
    },
    [handleClosed, mockExam.id, toast, t],
  );

  const selectOption = (optionIndex) => {
    setDrafts((all) => ({ ...all, [current]: { ...all[current], selectedOptionIndex: optionIndex } }));
    save(current, { selectedOptionIndex: optionIndex });
  };

  const flushOpen = useCallback(
    (index) => {
      window.clearTimeout(timers.current[index]);
      const text = drafts[index]?.answer ?? '';
      if (items[index].type !== 'open' || text.trim() === (lastSaved.current[index] ?? '').trim()) return null;
      return save(index, { answer: text });
    },
    [drafts, items, save],
  );

  const changeOpen = (text) => {
    const index = current;
    setDrafts((all) => ({ ...all, [index]: { ...all[index], answer: text } }));
    setStatus((all) => ({ ...all, [index]: all[index] === 'saving' ? 'saving' : 'dirty' }));
    window.clearTimeout(timers.current[index]);
    timers.current[index] = window.setTimeout(() => save(index, { answer: text }), AUTOSAVE_MS);
  };

  const goTo = (index) => {
    flushOpen(current);
    setCurrent(index);
  };

  const submit = useCallback(
    async ({ auto = false } = {}) => {
      if (finishedRef.current) return;
      setConfirmSubmit(false);
      setSubmitting(true);
      try {
        if (!auto) await flushOpen(current);
        else flushOpen(current)?.catch(() => null);
        const finished = await finishMockExam(mockExam.id);
        if (auto) toast.info(t('exam.timeUpToast'));
        goFinished(finished);
      } catch (error) {
        if (await handleClosed(error)) return;
        setSubmitting(false);
        toast.error(getErrorMessage(error, t('exam.submitFailed')));
      }
    },
    [current, flushOpen, goFinished, handleClosed, mockExam.id, toast, t],
  );

  const handleExpire = useCallback(() => {
    setTimeUp(true);
    submit({ auto: true });
  }, [submit]);

  // Warn before closing the tab while the exam is running (the timer keeps running on the server).
  useEffect(() => {
    const warn = (event) => {
      if (finishedRef.current) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);

  useEffect(() => () => Object.values(timers.current).forEach((id) => window.clearTimeout(id)), []);

  const statusText = {
    saving: t('exam.saving'),
    saved: t('exam.saved'),
    dirty: t('exam.unsaved'),
    error: t('exam.notSaved'),
  }[status[current]];

  return (
    <div className={styles.runner}>
      <div className={styles.topRow}>
        <div>
          <p className={styles.position} aria-live="polite">
            {t('common.questionOf', { number: current + 1, total: items.length })}
          </p>
          <p className={styles.savedCount}>
            {t('common.answeredOf', { done: savedCount, total: items.length })}
          </p>
        </div>
        <Countdown deadline={deadline} offsetMs={offsetMs} onExpire={handleExpire} />
      </div>

      {timeUp && (
        <Callout tone="warning" role="alert" title={t('exam.timeUp')}>
          {t('exam.submitting')}
        </Callout>
      )}

      <nav className={styles.dots} aria-label={t('header.questions')}>
        <ol role="list">
          {items.map((entry, index) => {
            const saved = status[index] === 'saved';
            return (
              <li key={index}>
                <button
                  type="button"
                  className={cx(styles.dot, saved && styles.dotSaved, index === current && styles.dotCurrent)}
                  onClick={() => goTo(index)}
                  aria-current={index === current ? 'step' : undefined}
                  aria-label={t(saved ? 'mock.dotAnswered' : 'mock.dotNotAnswered', { number: index + 1 })}
                  disabled={submitting}
                >
                  {index + 1}
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      <article className={styles.card} aria-labelledby="exam-question">
        <div className={styles.cardMeta}>
          <span className={styles.type}>{item.type === 'mcq' ? t('common.multipleChoice') : t('common.openQuestion')}</span>
          {statusText && (
            <span className={cx(styles.saveState, styles[`save-${status[current]}`])} role="status">
              {status[current] === 'saving' ? <Spinner size="sm" label={t('exam.savingLabel')} /> : status[current] === 'saved' ? <Check aria-hidden="true" /> : null}
              {statusText}
            </span>
          )}
        </div>
        <h1 id="exam-question" className={styles.prompt}>
          {item.prompt}
        </h1>

        {item.type === 'mcq' ? (
          <fieldset className={styles.options} disabled={submitting || timeUp}>
            <legend className="visually-hidden">{t('exam.chooseAnswer')}</legend>
            {item.options.map((option, index) => (
              <label
                key={`${index}-${option}`}
                className={cx(styles.option, draft.selectedOptionIndex === index && styles.optionSelected)}
              >
                <input
                  type="radio"
                  name={`${radioName}-${current}`}
                  value={index}
                  checked={draft.selectedOptionIndex === index}
                  onChange={() => selectOption(index)}
                  className={styles.radio}
                />
                <span className={styles.letter} aria-hidden="true">
                  {LETTERS[index]}
                </span>
                <span className={styles.optionText}>{option}</span>
              </label>
            ))}
          </fieldset>
        ) : (
          <Input
            key={current}
            label={t('common.yourAnswer')}
            multiline
            rows={9}
            value={draft.answer}
            onChange={(event) => changeOpen(event.target.value)}
            onBlur={() => flushOpen(current)}
            maxLength={MAX_ANSWER_LENGTH}
            showCount
            disabled={submitting || timeUp}
            hint={t('exam.answerHint')}
          />
        )}
      </article>

      <div className={styles.footer}>
        <Button variant="secondary" icon={ArrowLeft} onClick={() => goTo(current - 1)} disabled={current === 0 || submitting}>
          {t('common.previous')}
        </Button>
        <div className={styles.footerRight}>
          {current < items.length - 1 && (
            <Button variant="secondary" iconRight={ArrowRight} onClick={() => goTo(current + 1)} disabled={submitting}>
              {t('common.next')}
            </Button>
          )}
          <Button
            variant="accent"
            icon={Send}
            onClick={() => (unanswered > 0 ? setConfirmSubmit(true) : submit())}
            loading={submitting}
            disabled={timeUp}
          >
            {t('exam.submit')}
          </Button>
        </div>
      </div>

      <ConfirmDialog
        open={confirmSubmit}
        title={t('exam.submitTitle')}
        message={
          unanswered > 0
            ? `${t('setPractice.finishText', { count: unanswered })} ${t('exam.noChanges')}`
            : t('exam.noChanges')
        }
        confirmLabel={t('exam.submit')}
        cancelLabel={t('exam.keepWorking')}
        tone="primary"
        pending={submitting}
        onConfirm={() => submit()}
        onCancel={() => setConfirmSubmit(false)}
      />
    </div>
  );
}
