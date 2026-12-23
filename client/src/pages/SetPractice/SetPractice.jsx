import { useCallback, useId, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Eye, Flag, RotateCcw, Send } from 'lucide-react';
import { Badge } from '@/components/Badge/Badge';
import { Button } from '@/components/Button/Button';
import { ConfirmDialog } from '@/components/ConfirmDialog/ConfirmDialog';
import { EmptyState } from '@/components/EmptyState/EmptyState';
import { ErrorState } from '@/components/ErrorState/ErrorState';
import { Input } from '@/components/Input/Input';
import { PageHeader } from '@/components/PageHeader/PageHeader';
import { ProgressBar } from '@/components/ProgressBar/ProgressBar';
import { PageLoader } from '@/components/Spinner/Spinner';
import { useFetch } from '@/hooks/useAsync';
import { useToast } from '@/hooks/useToast';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { answerSetAttempt, finishSetAttempt, getSetAttempt, startSetAttempt } from '@/services/groups.service';
import { getErrorMessage, getErrorStatus } from '@/utils/errors';
import { ITEM_KIND_LABELS, OPTION_LETTERS } from '@/utils/groups';
import { formatScore, scoreTone } from '@/utils/score';
import { cx } from '@/utils/cx';
import { t, useT } from '@/i18n';
import { AnswerOptions } from '@/sections/MockExamRunner/AnswerOptions';
import { QuestionMap } from '@/sections/MockExamRunner/QuestionMap';
import frame from '@/sections/MockExamRunner/ExamFrame.module.scss';
import styles from './SetPractice.module.scss';

const answered = (item) => Boolean(item.answeredAt);
const SELF = [
  { value: 'knew', get label() { return t('setPractice.self.knew'); } },
  { value: 'partly', get label() { return t('setPractice.self.partly'); } },
  { value: 'missed', get label() { return t('setPractice.self.missed'); } },
];

function Solution({ item }) {
  const t = useT();
  return (
    <div className={styles.solution}>
      {item.feedback && <p>{item.feedback}</p>}
      {item.kind === 'mcq' && item.correctOptionIndex !== null && (
        <p>
          <strong>{t('setPractice.correctAnswerLabel')}</strong> {OPTION_LETTERS[item.correctOptionIndex]}) {item.options[item.correctOptionIndex]}
        </p>
      )}
      {item.modelAnswer && (
        <div>
          <p className={styles.label}>{t('common.modelAnswer')}</p>
          <p className={styles.pre}>{item.modelAnswer}</p>
        </div>
      )}
      {item.explanation && <p className={styles.pre}>{item.explanation}</p>}
      {item.points?.length > 0 && (
        <div>
          <p className={styles.label}>{t('setPractice.answerOutline')}</p>
          <ul>
            {item.points.map((p) => (
              <li key={p.text}>{p.text}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/** `children`: the bar under the question (previous, next, finish). */
function ItemView({ attempt, index, onAnswered, children }) {
  const t = useT();
  const toast = useToast();
  const radioName = useId();
  const item = attempt.items[index];
  const [selected, setSelected] = useState(null);
  const [text, setText] = useState('');
  const [revealed, setRevealed] = useState(false);
  const [pending, setPending] = useState(false);
  const done = answered(item);
  const locked = done || attempt.status === 'completed';

  const send = async (body) => {
    setPending(true);
    try {
      onAnswered(await answerSetAttempt(attempt.id, { index, ...body }));
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setPending(false);
    }
  };

  return (
    <article className={frame.sheet} aria-labelledby={`${radioName}-prompt`}>
      <div className={frame.question}>
        <div className={frame.meta}>
          <span>
            {ITEM_KIND_LABELS[item.kind]}
            {item.topicTitle ? ` · ${item.topicTitle}` : ''}
          </span>
          {locked && !done && <Badge tone="neutral">{t('common.notAnswered')}</Badge>}
        </div>
        <div>
          <h2 id={`${radioName}-prompt`} className={frame.prompt}>
            {item.prompt}
          </h2>
          {item.parts?.length > 0 && (
            <ul className={styles.parts}>
              {item.parts.map((part) => (
                <li key={part}>{part}</li>
              ))}
            </ul>
          )}
        </div>

        {item.kind === 'mcq' && (
          <AnswerOptions
            options={item.options}
            name={radioName}
            legend={t('common.chooseOneAnswer')}
            selected={locked ? item.selectedOptionIndex : selected}
            correct={locked ? item.correctOptionIndex : null}
            onSelect={locked ? undefined : setSelected}
            disabled={pending}
          />
        )}

        {item.kind === 'open' && !locked && (
          <Input label={t('common.yourAnswer')} multiline rows={7} value={text} onChange={(e) => setText(e.target.value)} maxLength={10000} />
        )}
        {item.kind === 'open' && locked && (
          <div>
            <p className={styles.label}>{t('common.yourAnswer')}</p>
            <p className={styles.pre}>{item.answer?.trim() ? item.answer : t('common.notAnswered')}</p>
          </div>
        )}

        {!locked && (
          <div className={styles.actions}>
            {item.kind === 'mcq' && (
              <Button icon={Send} onClick={() => send({ selectedOptionIndex: selected })} disabled={selected === null} loading={pending}>
                {t('common.checkAnswer')}
              </Button>
            )}
            {item.kind === 'open' && (
              <Button icon={Send} onClick={() => send({ answer: text })} disabled={!text.trim()} loading={pending}>
                {t('setPractice.grade')}
              </Button>
            )}
            {item.kind !== 'mcq' && !revealed && (
              <Button variant={item.kind === 'open' ? 'secondary' : 'primary'} icon={Eye} onClick={() => setRevealed(true)}>
                {item.kind === 'outline' ? t('setPractice.revealOutline') : t('setPractice.revealMyself')}
              </Button>
            )}
          </div>
        )}
        {!locked && revealed && (
          <div className={styles.selfBox} role="group" aria-label={t('setPractice.howWell')}>
            <p className={styles.label}>{t('setPractice.howWell')}</p>
            <p className={styles.muted}>{t('setPractice.rateFirst')}</p>
            <div className={styles.selfButtons}>
              {SELF.map((s) => (
                <Button key={s.value} variant="secondary" onClick={() => send({ selfAssessment: s.value })} disabled={pending}>
                  {s.label}
                </Button>
              ))}
            </div>
          </div>
        )}

        {locked && (
          <div className={styles.result}>
            {done && (
              <p className={cx(styles.itemScore, styles[scoreTone(item.score)])}>
                <span className={styles.itemValue}>
                  {formatScore(item.score)}
                  <small>/10</small>
                </span>
                {item.selfAssessment ? SELF.find((s) => s.value === item.selfAssessment)?.label : t('setPractice.score')}
              </p>
            )}
            <Solution item={item} />
          </div>
        )}
      </div>
      {children}
    </article>
  );
}

export default function SetPractice() {
  const t = useT();
  const { attemptId } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const fetcher = useCallback((signal) => getSetAttempt(attemptId, { signal }), [attemptId]);
  const { data: attempt, error, initialLoading, reload, setData } = useFetch(fetcher);
  useDocumentTitle(attempt ? t('setPractice.docTitle', { title: attempt.setTitle }) : t('setPractice.practice'));
  const [current, setCurrent] = useState(null);
  const [confirmFinish, setConfirmFinish] = useState(false);
  const [pending, setPending] = useState(false);
  const [restarting, setRestarting] = useState(false);

  const [prevAttemptId, setPrevAttemptId] = useState(attemptId);
  if (prevAttemptId !== attemptId) {
    setPrevAttemptId(attemptId);
    setCurrent(null);
  }

  if (initialLoading) return <PageLoader label={t('setPractice.loading')} />;
  if (error && !attempt) {
    return getErrorStatus(error) === 404 ? (
      <EmptyState title={t('setPractice.notFoundTitle')} description={t('setPractice.notFoundText')} action={<Button to="/groups">{t('group.yourGroups')}</Button>} />
    ) : (
      <ErrorState title={t('setPractice.failed')} error={error} onRetry={reload} />
    );
  }

  const firstOpen = attempt.items.findIndex((item) => !answered(item));
  const rawIndex = current ?? (firstOpen === -1 ? 0 : firstOpen);
  const index = Math.min(Math.max(0, rawIndex), Math.max(0, attempt.items.length - 1));
  const finished = attempt.status === 'completed';
  const setLink = `/groups/${attempt.groupId}/sets/${attempt.setId}`;

  const finish = async () => {
    setPending(true);
    try {
      setData(await finishSetAttempt(attempt.id));
      setConfirmFinish(false);
      setCurrent(0);
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setPending(false);
    }
  };

  const again = async () => {
    if (restarting) return;
    setRestarting(true);
    try {
      const next = await startSetAttempt(attempt.setId, {});
      setCurrent(null);
      navigate(`/practice/${next.id}`);
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setRestarting(false);
    }
  };

  const allDone = firstOpen === -1;
  const last = index >= attempt.itemCount - 1;
  const currentDone = answered(attempt.items[index]);
  const answeredText = t('common.answeredOf', { done: attempt.answeredCount, total: attempt.itemCount });
  return (
    <div className={styles.page}>
      <PageHeader
        back={{ to: setLink, label: t('setPractice.backToSet') }}
        title={attempt.setTitle}
        description={finished ? t('setPractice.results') : t('setPractice.practising')}
      />

      {finished && (
        <section className={styles.summary} aria-label={t('setPractice.result')}>
          <p className={cx(styles.bigScore, styles[scoreTone(attempt.totalScore)])}>
            {formatScore(attempt.totalScore)}
            <span>/10</span>
          </p>
          <p className={styles.summaryText}>{t('setPractice.summary', { done: attempt.answeredCount, total: attempt.itemCount })}</p>
          <Button icon={RotateCcw} onClick={again} loading={restarting}>
            {t('setPractice.again')}
          </Button>
        </section>
      )}

      <div className={frame.frame}>
        <div className={frame.status}>
          <p className={frame.position} aria-live="polite">
            {t('common.questionOf', { number: index + 1, total: attempt.itemCount })}
          </p>
        </div>
        <div className={frame.layout}>
          <ItemView
            key={`${attempt.id}-${index}`}
            attempt={attempt}
            index={index}
            onAnswered={(next) => {
              setCurrent(index); // stay on the question to show the feedback
              setData(next);
            }}
          >
            <div className={frame.nav}>
              <Button variant="ghost" icon={ArrowLeft} onClick={() => setCurrent(Math.max(0, index - 1))} disabled={index === 0} className={frame.back}>
                {t('common.previous')}
              </Button>
              <div className={frame.navMain}>
                <Button
                  variant={currentDone && !last && !finished ? 'primary' : 'secondary'}
                  iconRight={ArrowRight}
                  onClick={() => setCurrent(Math.min(attempt.itemCount - 1, index + 1))}
                  disabled={last}
                >
                  {t('common.next')}
                </Button>
              </div>
            </div>
          </ItemView>

          <aside className={frame.side} aria-label={t('common.progress')}>
            <p className={frame.sideTitle}>{answeredText}</p>
            <ProgressBar value={attempt.answeredCount} max={attempt.itemCount} size="sm" valueText={answeredText} />
            <QuestionMap
              current={index}
              onSelect={setCurrent}
              items={attempt.items.map((item, i) =>
                answered(item)
                  ? { tone: scoreTone(item.score), label: t('setPractice.dotScored', { number: i + 1, score: formatScore(item.score) }) }
                  : { tone: null, label: t('common.questionNumber', { number: i + 1 }) },
              )}
            />
            {!finished && (
              <div className={frame.sideEnd}>
                <Button variant={allDone ? 'accent' : 'secondary'} icon={Flag} onClick={() => (allDone ? finish() : setConfirmFinish(true))} loading={pending}>
                  {t('setPractice.finish')}
                </Button>
              </div>
            )}
          </aside>
        </div>
      </div>
      <ConfirmDialog
        open={confirmFinish}
        title={t('setPractice.finishTitle')}
        message={t('setPractice.finishText', { count: attempt.itemCount - attempt.answeredCount })}
        confirmLabel={t('setPractice.finish')}
        tone="primary"
        pending={pending}
        onConfirm={finish}
        onCancel={() => setConfirmFinish(false)}
      />
    </div>
  );
}
