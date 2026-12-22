import { useId, useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, Flag, Send } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { Callout } from '@/components/Callout/Callout';
import { ConfirmDialog } from '@/components/ConfirmDialog/ConfirmDialog';
import { Input } from '@/components/Input/Input';
import { ProgressBar } from '@/components/ProgressBar/ProgressBar';
import { Spinner } from '@/components/Spinner/Spinner';
import { useToast } from '@/hooks/useToast';
import { finishMockExam, getMockExam, submitAnswer } from '@/services/mockExams.service';
import { getErrorCode, getErrorMessage, getErrorStatus } from '@/utils/errors';
import { formatScore, isAnswered, scoreTone } from '@/utils/score';
import { cx } from '@/utils/cx';
import { AnsweredItem } from './AnsweredItem';
import { useT } from '@/i18n';
import styles from './MockExamRunner.module.scss';

const LETTERS = 'ABCDEF';
const MAX_ANSWER_LENGTH = 10000;

/**
 * One-question-at-a-time runner. `onUpdate(mockExam)` stores the latest server state;
 * `onFinished()` switches the page to the results view.
 */
export function MockExamRunner({ mockExam, initialIndex, onUpdate, onFinished }) {
  const t = useT();
  const toast = useToast();
  const radioName = useId();
  const items = mockExam.items;
  const [current, setCurrent] = useState(() => {
    if (typeof initialIndex === 'number') return initialIndex;
    const firstOpen = items.findIndex((item) => !isAnswered(item));
    return firstOpen === -1 ? 0 : firstOpen;
  });
  const [drafts, setDrafts] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [finishing, setFinishing] = useState(false);
  const [confirmFinish, setConfirmFinish] = useState(false);

  const item = items[current];
  const answered = isAnswered(item);
  const draft = drafts[current] ?? {};
  const answeredCount = useMemo(() => items.filter(isAnswered).length, [items]);
  const unanswered = items.length - answeredCount;
  const completed = mockExam.status === 'completed';
  const isLast = current === items.length - 1;
  const canSubmit = item.type === 'mcq' ? typeof draft.selectedOptionIndex === 'number' : Boolean(draft.answer?.trim());

  const setDraft = (changes) => setDrafts((all) => ({ ...all, [current]: { ...all[current], ...changes } }));

  const goTo = (index) => {
    setSubmitError('');
    setCurrent(index);
  };

  const refresh = async () => {
    const latest = await getMockExam(mockExam.id);
    onUpdate(latest);
    return latest;
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!canSubmit || submitting) return;
    setSubmitting(true);
    setSubmitError('');
    try {
      const payload =
        item.type === 'mcq' ? { index: current, selectedOptionIndex: draft.selectedOptionIndex } : { index: current, answer: draft.answer.trim() };
      const result = await submitAnswer(mockExam.id, payload);
      if (result.mockExam) {
        onUpdate(result.mockExam);
      } else {
        onUpdate({ ...mockExam, items: items.map((existing, index) => (index === current ? result.item : existing)) });
      }
    } catch (error) {
      const code = getErrorCode(error);
      if (code === 'ALREADY_ANSWERED') {
        await refresh().catch(() => null);
        toast.info(t('mock.run.alreadyAnswered'));
      } else if (code === 'MOCK_EXAM_COMPLETED') {
        await refresh().catch(() => null);
        onFinished();
      } else if (getErrorStatus(error) === 429) {
        setSubmitError(
          getErrorMessage(error, t('mock.run.limit')),
        );
      } else {
        setSubmitError(getErrorMessage(error, t('mock.run.gradeFailed')));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const finish = async () => {
    setConfirmFinish(false);
    setFinishing(true);
    try {
      const finished = await finishMockExam(mockExam.id);
      onUpdate(finished);
      onFinished();
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setFinishing(false);
    }
  };

  const requestFinish = () => {
    if (unanswered > 0) setConfirmFinish(true);
    else finish();
  };

  return (
    <div className={styles.runner}>
      <div className={styles.progressRow}>
        <p className={styles.position} aria-live="polite">
          {t('common.questionOf', { number: current + 1, total: items.length })}
        </p>
        <ProgressBar
          value={answeredCount}
          max={items.length}
          size="sm"
          tone="accent"
          label={t('mock.run.answeredCount', { count: answeredCount })}
          valueText={t('common.answeredOf', { done: answeredCount, total: items.length })}
          className={styles.progress}
        />
      </div>

      <nav className={styles.dots} aria-label={t('header.questions')}>
        <ol role="list">
          {items.map((entry, index) => {
            const done = isAnswered(entry);
            return (
              <li key={index}>
                <button
                  type="button"
                  className={cx(styles.dot, done && styles[`dot-${scoreTone(entry.score)}`], index === current && styles.dotCurrent)}
                  onClick={() => goTo(index)}
                  aria-current={index === current ? 'step' : undefined}
                  aria-label={done ? t('mock.dotScored', { number: index + 1, score: formatScore(entry.score) }) : t('mock.dotNotAnswered', { number: index + 1 })}
                  disabled={submitting}
                >
                  {index + 1}
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      <article className={styles.card} aria-labelledby="mock-question">
        <div className={styles.cardMeta}>
          <span className={styles.type}>{item.type === 'mcq' ? t('common.multipleChoice') : t('common.openQuestion')}</span>
          {answered && <span className={styles.answeredTag}>{t('setPractice.answered')}</span>}
        </div>
        <h1 id="mock-question" className={styles.prompt}>
          {item.prompt}
        </h1>

        {answered ? (
          <AnsweredItem item={item} />
        ) : (
          <form onSubmit={handleSubmit} className={styles.form} aria-busy={submitting}>
            {item.type === 'mcq' ? (
              <fieldset className={styles.options} disabled={submitting || completed}>
                <legend className="visually-hidden">{t('common.chooseOneAnswer')}</legend>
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
                      onChange={() => setDraft({ selectedOptionIndex: index })}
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
                label={t('common.yourAnswer')}
                multiline
                rows={9}
                value={draft.answer ?? ''}
                onChange={(event) => setDraft({ answer: event.target.value })}
                maxLength={MAX_ANSWER_LENGTH}
                showCount
                disabled={submitting || completed}
                hint={t('mock.run.answerHint')}
              />
            )}

            {submitError && (
              <Callout tone="danger" role="alert">
                {submitError}
              </Callout>
            )}

            {submitting ? (
              <div className={styles.grading}>
                <Spinner size="sm" label={item.type === 'open' ? t('mock.run.scoring') : t('mock.run.checking')} showLabel />
              </div>
            ) : (
              !completed && (
                <div className={styles.submitRow}>
                  <Button type="submit" icon={Send} disabled={!canSubmit}>
                    {t('mock.run.submit')}
                  </Button>
                  {!isLast && (
                    <Button variant="ghost" onClick={() => goTo(current + 1)}>
                      {t('mock.skip')}
                    </Button>
                  )}
                </div>
              )
            )}
          </form>
        )}
      </article>

      <div className={styles.footer}>
        <Button variant="secondary" icon={ArrowLeft} onClick={() => goTo(current - 1)} disabled={current === 0 || submitting}>
          {t('common.previous')}
        </Button>
        <div className={styles.footerRight}>
          {!isLast && (
            <Button
              variant={answered ? 'primary' : 'secondary'}
              iconRight={ArrowRight}
              onClick={() => goTo(current + 1)}
              disabled={submitting}
              className={styles.nextButton}
            >
              {t('common.next')}
            </Button>
          )}
          {completed ? (
            <Button variant="accent" icon={Flag} onClick={onFinished} className={styles.finishButton}>
              {t('mock.run.viewResults')}
            </Button>
          ) : (
            (isLast || answeredCount === items.length) && (
              <Button
                variant="accent"
                icon={Flag}
                onClick={requestFinish}
                loading={finishing}
                disabled={submitting}
                className={styles.finishButton}
              >
                {t('mock.run.finish')}
              </Button>
            )
          )}
        </div>
      </div>

      {!completed && !isLast && answeredCount < items.length && (
        <p className={styles.finishHint}>
          {t('mock.run.stopEarly')}{' '}
          <button type="button" className={styles.linkButton} onClick={requestFinish} disabled={submitting || finishing}>
            {t('mock.run.finishNow')}
          </button>
        </p>
      )}

      <ConfirmDialog
        open={confirmFinish}
        title={t('mock.run.finishTitle')}
        message={t('setPractice.finishText', { count: unanswered })}
        confirmLabel={t('mock.run.finish')}
        cancelLabel={t('mock.run.keepAnswering')}
        tone="primary"
        pending={finishing}
        onConfirm={finish}
        onCancel={() => setConfirmFinish(false)}
      />
    </div>
  );
}
