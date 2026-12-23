import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Send } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { Callout } from '@/components/Callout/Callout';
import { ConfirmDialog } from '@/components/ConfirmDialog/ConfirmDialog';
import { Input } from '@/components/Input/Input';
import { ProgressBar } from '@/components/ProgressBar/ProgressBar';
import { Spinner } from '@/components/Spinner/Spinner';
import { useToast } from '@/hooks/useToast';
import { finishMockExam, getMockExam, saveExamAnswer } from '@/services/mockExams.service';
import { getErrorCode, getErrorMessage } from '@/utils/errors';
import { cx } from '@/utils/cx';
import { AnswerOptions } from '@/sections/MockExamRunner/AnswerOptions';
import { QuestionMap } from '@/sections/MockExamRunner/QuestionMap';
import frame from '@/sections/MockExamRunner/ExamFrame.module.scss';
import { Countdown } from './Countdown';
import { useT } from '@/i18n';
import styles from './ExamModeRunner.module.scss';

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
  const [submitError, setSubmitError] = useState('');
  const [timeUp, setTimeUp] = useState(false);
  const finishedRef = useRef(false);
  const submittingRef = useRef(false);
  const saveSeqRef = useRef({});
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
      const seq = (saveSeqRef.current[index] = (saveSeqRef.current[index] ?? 0) + 1);
      setStatus((all) => ({ ...all, [index]: 'saving' }));
      try {
        const result = await saveExamAnswer(mockExam.id, { index, ...payload });
        if (typeof payload.answer === 'string') lastSaved.current[index] = payload.answer;
        if (saveSeqRef.current[index] === seq) {
          setStatus((all) => ({ ...all, [index]: result.item.savedAt ? 'saved' : null }));
        }
      } catch (error) {
        if (await handleClosed(error)) return;
        if (saveSeqRef.current[index] === seq) {
          setStatus((all) => ({ ...all, [index]: 'error' }));
        }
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

  const flushAllOpen = useCallback(async () => {
    const pending = items.map((_, i) => flushOpen(i)).filter(Boolean);
    if (pending.length) await Promise.all(pending);
  }, [flushOpen, items]);

  const changeOpen = (text) => {
    const index = current;
    saveSeqRef.current[index] = (saveSeqRef.current[index] ?? 0) + 1;
    setDrafts((all) => ({ ...all, [index]: { ...all[index], answer: text } }));
    setStatus((all) => ({ ...all, [index]: 'dirty' }));
    window.clearTimeout(timers.current[index]);
    timers.current[index] = window.setTimeout(() => save(index, { answer: text }), AUTOSAVE_MS);
  };

  const goTo = (index) => {
    flushOpen(current);
    setCurrent(index);
  };

  const submit = useCallback(
    async ({ auto = false } = {}) => {
      if (finishedRef.current || submittingRef.current) return;
      submittingRef.current = true;
      setConfirmSubmit(false);
      setSubmitting(true);
      setSubmitError('');
      try {
        if (!auto) await flushAllOpen();
        else await flushAllOpen().catch(() => null);
        const finished = await finishMockExam(mockExam.id);
        if (auto) toast.info(t('exam.timeUpToast'));
        goFinished(finished);
      } catch (error) {
        if (await handleClosed(error)) return;
        submittingRef.current = false;
        setSubmitting(false);
        const msg = getErrorMessage(error, t('exam.submitFailed'));
        setSubmitError(msg);
        toast.error(msg);
      }
    },
    [flushAllOpen, goFinished, handleClosed, mockExam.id, toast, t],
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

  const isLast = current === items.length - 1;
  const requestSubmit = () => (unanswered > 0 ? setConfirmSubmit(true) : submit());
  const submitButton = (variant) => (
    <Button variant={variant} icon={Send} onClick={requestSubmit} loading={submitting} disabled={timeUp && !submitError}>
      {t('exam.submit')}
    </Button>
  );

  return (
    <div className={frame.frame}>
      <div className={cx(frame.status, frame.statusSticky)}>
        <div>
          <p className={frame.position} aria-live="polite">
            {t('common.questionOf', { number: current + 1, total: items.length })}
          </p>
          <p className={frame.positionNote}>{t('common.answeredOf', { done: savedCount, total: items.length })}</p>
        </div>
        <Countdown deadline={deadline} offsetMs={offsetMs} onExpire={handleExpire} />
      </div>

      {timeUp && (
        <Callout tone={submitError ? 'danger' : 'warning'} role="alert" title={t('exam.timeUp')}>
          <p>{submitError || t('exam.submitting')}</p>
          {submitError && (
            <Button size="sm" onClick={() => submit()} loading={submitting}>
              {t('exam.submit')}
            </Button>
          )}
        </Callout>
      )}

      <div className={frame.layout}>
        <article className={frame.sheet} aria-labelledby="exam-question">
          <div className={frame.question}>
            <div className={frame.meta}>
              <span>{item.type === 'mcq' ? t('common.multipleChoice') : t('common.openQuestion')}</span>
              {statusText && (
                <span className={cx(styles.saveState, styles[`save-${status[current]}`])} role="status">
                  {status[current] === 'saving' ? <Spinner size="sm" label={t('exam.savingLabel')} /> : status[current] === 'saved' ? <Check aria-hidden="true" /> : null}
                  {statusText}
                </span>
              )}
            </div>
            <h1 id="exam-question" className={frame.prompt}>
              {item.prompt}
            </h1>

            {item.type === 'mcq' ? (
              <AnswerOptions
                options={item.options}
                name={`${radioName}-${current}`}
                legend={t('exam.chooseAnswer')}
                selected={draft.selectedOptionIndex}
                onSelect={selectOption}
                disabled={submitting || timeUp}
              />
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
          </div>

          <div className={frame.nav}>
            <Button variant="ghost" icon={ArrowLeft} onClick={() => goTo(current - 1)} disabled={current === 0 || submitting} className={frame.back}>
              {t('common.previous')}
            </Button>
            <div className={frame.navMain}>
              {isLast ? (
                submitButton('accent')
              ) : (
                <Button iconRight={ArrowRight} onClick={() => goTo(current + 1)} disabled={submitting}>
                  {t('common.next')}
                </Button>
              )}
            </div>
          </div>
        </article>

        <aside className={cx(frame.side, frame.sideBelowClock)} aria-label={t('common.progress')}>
          <p className={frame.sideTitle}>{t('common.answeredOf', { done: savedCount, total: items.length })}</p>
          <ProgressBar value={savedCount} max={items.length} size="sm" valueText={t('common.answeredOf', { done: savedCount, total: items.length })} />
          <QuestionMap
            current={current}
            onSelect={goTo}
            disabled={submitting}
            items={items.map((entry, index) => {
              const saved = status[index] === 'saved';
              return { tone: saved ? 'saved' : null, label: t(saved ? 'mock.dotAnswered' : 'mock.dotNotAnswered', { number: index + 1 }) };
            })}
          />
          <div className={frame.sideEnd}>
            <p className={frame.sideNote}>{t('exam.noChanges')}</p>
            {!isLast && submitButton(unanswered === 0 ? 'accent' : 'secondary')}
          </div>
        </aside>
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
