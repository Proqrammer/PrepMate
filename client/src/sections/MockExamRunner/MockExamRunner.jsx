import { useId, useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, Flag, Send } from 'lucide-react';
import { Badge } from '@/components/Badge/Badge';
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
import { AnswerOptions } from './AnswerOptions';
import { AnsweredItem } from './AnsweredItem';
import { QuestionMap } from './QuestionMap';
import { useT } from '@/i18n';
import frame from './ExamFrame.module.scss';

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

  const formId = `${radioName}-form`;
  const open = !answered && !completed;
  // The footer shows one main action: submit, next question, or finish.
  const finishHere = answered && !completed && (isLast || unanswered === 0);
  const finishButton = (props) => (
    <Button icon={Flag} onClick={requestFinish} loading={finishing} disabled={submitting} {...props} />
  );

  return (
    <div className={frame.frame}>
      <div className={frame.status}>
        <p className={frame.position} aria-live="polite">
          {t('common.questionOf', { number: current + 1, total: items.length })}
        </p>
      </div>

      <div className={frame.layout}>
        <article className={frame.sheet} aria-labelledby="mock-question">
          <div className={frame.question}>
            <div className={frame.meta}>
              <span>{item.type === 'mcq' ? t('common.multipleChoice') : t('common.openQuestion')}</span>
              {(answered || completed) && (
                <Badge tone={answered ? 'neutral' : 'warning'}>{answered ? t('setPractice.answered') : t('common.notAnswered')}</Badge>
              )}
            </div>
            <h1 id="mock-question" className={frame.prompt}>
              {item.prompt}
            </h1>

            {answered || completed ? (
              <AnsweredItem item={completed && !answered ? { ...item, score: item.score ?? 0 } : item} />
            ) : (
              <form id={formId} onSubmit={handleSubmit} className={frame.form} aria-busy={submitting}>
                {item.type === 'mcq' ? (
                  <AnswerOptions
                    options={item.options}
                    name={`${radioName}-${current}`}
                    legend={t('common.chooseOneAnswer')}
                    selected={draft.selectedOptionIndex ?? null}
                    onSelect={(index) => setDraft({ selectedOptionIndex: index })}
                    disabled={submitting || completed}
                  />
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
                {submitting && <Spinner size="sm" label={item.type === 'open' ? t('mock.run.scoring') : t('mock.run.checking')} showLabel />}
              </form>
            )}
          </div>

          <div className={frame.nav}>
            <Button variant="ghost" icon={ArrowLeft} onClick={() => goTo(current - 1)} disabled={current === 0 || submitting} className={frame.back}>
              {t('common.previous')}
            </Button>
            <div className={frame.navMain}>
              {open && !isLast && (
                <Button variant="secondary" iconRight={ArrowRight} onClick={() => goTo(current + 1)} disabled={submitting}>
                  {t('mock.skip')}
                </Button>
              )}
              {open && (
                <Button type="submit" form={formId} icon={Send} disabled={!canSubmit} loading={submitting}>
                  {t('mock.run.submit')}
                </Button>
              )}
              {!open && !isLast && (
                <Button variant={finishHere ? 'secondary' : 'primary'} iconRight={ArrowRight} onClick={() => goTo(current + 1)} disabled={submitting}>
                  {t('common.next')}
                </Button>
              )}
              {finishHere && finishButton({ variant: 'accent', children: t('mock.run.finish') })}
              {completed && isLast && (
                <Button icon={Flag} onClick={onFinished}>
                  {t('mock.run.viewResults')}
                </Button>
              )}
            </div>
          </div>
        </article>

        <aside className={frame.side} aria-label={t('common.progress')}>
          <p className={frame.sideTitle}>{t('common.answeredOf', { done: answeredCount, total: items.length })}</p>
          <ProgressBar value={answeredCount} max={items.length} size="sm" valueText={t('common.answeredOf', { done: answeredCount, total: items.length })} />
          <QuestionMap
            current={current}
            onSelect={goTo}
            disabled={submitting}
            items={items.map((entry, index) =>
              isAnswered(entry)
                ? { tone: scoreTone(entry.score), label: t('mock.dotScored', { number: index + 1, score: formatScore(entry.score) }) }
                : completed
                  ? { tone: 'danger', label: t('mock.dotScored', { number: index + 1, score: formatScore(0) }) }
                  : { tone: null, label: t('mock.dotNotAnswered', { number: index + 1 }) },
            )}
          />
          {completed && !isLast && (
            <div className={frame.sideEnd}>
              <Button variant="secondary" icon={Flag} onClick={onFinished}>
                {t('mock.run.viewResults')}
              </Button>
            </div>
          )}
          {!completed && !finishHere && (
            <div className={frame.sideEnd}>
              <p className={frame.sideNote}>{t('mock.run.stopEarly')}</p>
              {finishButton({ variant: 'secondary', children: t('mock.run.finishNow') })}
            </div>
          )}
        </aside>
      </div>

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
