import { useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, CheckCheck, RotateCcw, X } from 'lucide-react';
import { Checkbox } from '@/components/Checkbox/Checkbox';
import { Button } from '@/components/Button/Button';
import { Callout } from '@/components/Callout/Callout';
import { EmptyState } from '@/components/EmptyState/EmptyState';
import { Input } from '@/components/Input/Input';
import { ProgressBar } from '@/components/ProgressBar/ProgressBar';
import { SegmentedControl } from '@/components/SegmentedControl/SegmentedControl';
import { useToast } from '@/hooks/useToast';
import { gradeExamAnswer, updateExamQuestion } from '@/services/examQuestions.service';
import frame from '@/sections/MockExamRunner/ExamFrame.module.scss';
import answerStyles from '@/sections/MockExamRunner/AnsweredItem.module.scss';
import { cx } from '@/utils/cx';
import { getErrorMessage } from '@/utils/errors';
import { formatScore, scoreTone } from '@/utils/score';
import { AnswerOutline } from './AnswerOutline';
import { CONFIDENCE_OPTIONS } from './examQuestionUtils';
import { useT } from '@/i18n';
import styles from './ExamQuestions.module.scss';

const CONFIDENCE_RANK = { not_ready: 0, almost: 2, ready: 3 };

/**
 * Self-test: one question at a time (least ready first). The answer is graded by the free local
 * grader against the answer outline from the student's own materials.
 */
export function SelfTest({ subjectId, questions, onChange, onExit }) {
  const t = useT();
  const toast = useToast();
  // The queue is fixed when the self-test starts so questions do not jump around while answering.
  const [queue] = useState(() =>
    questions
      .filter((q) => q.matchStrength === 'strong' || q.matchStrength === 'weak')
      .sort((a, b) => (CONFIDENCE_RANK[a.confidence] ?? 1) - (CONFIDENCE_RANK[b.confidence] ?? 1) || a.order - b.order)
      .map((q) => q.id),
  );
  const byId = useMemo(() => new Map(questions.map((q) => [q.id, q])), [questions]);
  const [index, setIndex] = useState(0);
  const [answer, setAnswer] = useState('');
  const [result, setResult] = useState(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [saveAnswer, setSaveAnswer] = useState(false);

  const question = byId.get(queue[index]);

  if (!queue.length || !question) {
    return (
      <EmptyState
        icon={CheckCheck}
        title={t('examQuestions.test.emptyTitle')}
        description={t('examQuestions.test.emptyText')}
        action={<Button onClick={onExit}>{t('examQuestions.test.backToList')}</Button>}
      />
    );
  }

  const go = (next) => {
    setIndex(next);
    setAnswer('');
    setResult(null);
    setError('');
  };

  const check = async () => {
    setPending(true);
    setError('');
    try {
      const data = await gradeExamAnswer(question.id, answer, { saveAnswer });
      setResult(data.result);
      onChange(data.examQuestion);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setPending(false);
    }
  };

  const setConfidence = async (confidence) => {
    try {
      onChange(await updateExamQuestion(question.id, { confidence }));
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  return (
    <section className={styles.selfTest} aria-labelledby="self-test-title">
      <div className={styles.selfTestHead}>
        <div>
          <h2 id="self-test-title" className={styles.selfTestTitle}>
            {t('examQuestions.selfTest')}
          </h2>
          <p className={styles.muted}>{t('common.questionOf', { number: index + 1, total: queue.length })}</p>
        </div>
        <Button variant="secondary" size="sm" icon={X} onClick={onExit}>
          {t('examQuestions.test.end')}
        </Button>
      </div>
      <ProgressBar value={index + 1} max={queue.length} size="sm" valueText={t('common.questionOf', { number: index + 1, total: queue.length })} />

      <div className={frame.sheet}>
        <div className={frame.question}>
          <div>
            {question.group && <p className={styles.questionGroup}>{question.group}</p>}
            <h3 className={frame.prompt}>{question.text}</h3>
            {question.parts?.length > 0 && (
              <ul className={styles.parts}>
                {question.parts.map((part) => (
                  <li key={part}>{part}</li>
                ))}
              </ul>
            )}
          </div>

          {!result ? (
            <>
              <Input
                label={t('common.yourAnswer')}
                hint={t('examQuestions.test.answerHint')}
                multiline
                rows={8}
                maxLength={20_000}
                value={answer}
                onChange={(event) => setAnswer(event.target.value)}
                readOnly={pending}
                data-autofocus
              />
              <label className={styles.checkbox}>
                <Checkbox checked={saveAnswer} onChange={(event) => setSaveAnswer(event.target.checked)} />
                {t('examQuestions.test.saveAsAnswer')}
              </label>
              {error && (
                <Callout tone="danger" role="alert">
                  {error}
                </Callout>
              )}
            </>
          ) : (
            <div className={styles.result} aria-live="polite">
              <div className={cx(answerStyles.score, answerStyles[scoreTone(result.score)])}>
                <p className={answerStyles.value}>
                  <span className="visually-hidden">{t('examQuestions.test.score', { score: formatScore(result.score) })}</span>
                  <span aria-hidden="true">
                    {formatScore(result.score)}
                    <small>/10</small>
                  </span>
                </p>
                <p className={answerStyles.feedback}>{result.feedback}</p>
              </div>
              <details className={styles.yourAnswer}>
                <summary>{t('common.yourAnswer')}</summary>
                <p>{answer}</p>
              </details>
              <AnswerOutline subjectId={subjectId} question={question} />
              <SegmentedControl
                legend={t('examQuestions.test.howReady')}
                options={CONFIDENCE_OPTIONS}
                value={question.confidence ?? ''}
                onChange={setConfidence}
                className={styles.confidence}
              />
            </div>
          )}
        </div>

        <div className={frame.nav}>
          {!result ? (
            <>
              <Button variant="ghost" icon={ArrowLeft} disabled={index === 0 || pending} onClick={() => go(index - 1)} className={frame.back}>
                {t('common.previous')}
              </Button>
              <div className={frame.navMain}>
                <Button variant="secondary" onClick={() => go((index + 1) % queue.length)} disabled={pending}>
                  {t('examQuestions.test.skip')}
                </Button>
                <Button icon={CheckCheck} onClick={check} loading={pending} disabled={!answer.trim()}>
                  {t('examQuestions.test.check')}
                </Button>
              </div>
            </>
          ) : (
            <div className={frame.navMain}>
              <Button variant="secondary" icon={RotateCcw} onClick={() => go(index)}>
                {t('common.tryAgain')}
              </Button>
              {index + 1 < queue.length ? (
                <Button iconRight={ArrowRight} onClick={() => go(index + 1)}>
                  {t('quiz.nextQuestion')}
                </Button>
              ) : (
                <Button onClick={onExit}>{t('setPractice.finish')}</Button>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
