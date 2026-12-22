import { useCallback, useId, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Eye, Flag, RotateCcw, Send } from 'lucide-react';
import { Badge } from '@/components/Badge/Badge';
import { Button } from '@/components/Button/Button';
import { Callout } from '@/components/Callout/Callout';
import { ConfirmDialog } from '@/components/ConfirmDialog/ConfirmDialog';
import { EmptyState } from '@/components/EmptyState/EmptyState';
import { ErrorState } from '@/components/ErrorState/ErrorState';
import { Input } from '@/components/Input/Input';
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
import styles from './SetPractice.module.scss';

const answered = (item) => Boolean(item.answeredAt);
const SELF = [
  { value: 'knew', get label() { return t('setPractice.self.knew'); }, tone: 'success' },
  { value: 'partly', get label() { return t('setPractice.self.partly'); }, tone: 'warning' },
  { value: 'missed', get label() { return t('setPractice.self.missed'); }, tone: 'danger' },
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
          <strong>{t('common.modelAnswer')}</strong>
          <p className={styles.pre}>{item.modelAnswer}</p>
        </div>
      )}
      {item.explanation && <p className={styles.pre}>{item.explanation}</p>}
      {item.points?.length > 0 && (
        <div>
          <strong>{t('setPractice.answerOutline')}</strong>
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

function ItemView({ attempt, index, onAnswered }) {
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
    <article className={styles.item} aria-labelledby={`${radioName}-prompt`}>
      <p className={styles.kind}>
        {ITEM_KIND_LABELS[item.kind]}
        {item.topicTitle ? ` · ${item.topicTitle}` : ''}
      </p>
      <h2 id={`${radioName}-prompt`} className={styles.prompt}>
        {item.prompt}
      </h2>
      {item.parts?.length > 0 && (
        <ul className={styles.parts}>
          {item.parts.map((part) => (
            <li key={part}>{part}</li>
          ))}
        </ul>
      )}

      {item.kind === 'mcq' && (
        <fieldset className={styles.options} disabled={locked || pending}>
          <legend className="visually-hidden">{t('common.chooseOneAnswer')}</legend>
          {item.options.map((option, i) => {
            const chosen = locked ? item.selectedOptionIndex === i : selected === i;
            const correct = locked && item.correctOptionIndex === i;
            const wrong = locked && chosen && !correct;
            return (
              <label key={`${i}-${option}`} className={cx(styles.option, chosen && styles.optionSelected, correct && styles.optionCorrect, wrong && styles.optionWrong)}>
                <input type="radio" name={radioName} className="visually-hidden" checked={chosen} onChange={() => setSelected(i)} />
                <span className={styles.letter} aria-hidden="true">
                  {OPTION_LETTERS[i]}
                </span>
                <span className={styles.optionText}>{option}</span>
              </label>
            );
          })}
        </fieldset>
      )}

      {item.kind === 'open' && !locked && (
        <Input label={t('common.yourAnswer')} multiline rows={6} value={text} onChange={(e) => setText(e.target.value)} maxLength={10000} />
      )}
      {item.kind === 'open' && locked && item.answer && <p className={styles.yourAnswer}>{item.answer}</p>}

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
            <Button variant="secondary" icon={Eye} onClick={() => setRevealed(true)}>
              {item.kind === 'outline' ? t('setPractice.revealOutline') : t('setPractice.revealMyself')}
            </Button>
          )}
        </div>
      )}
      {!locked && revealed && (
        <Callout tone="info" title={t('setPractice.howWell')}>
          <p className={styles.muted}>{t('setPractice.rateFirst')}</p>
          <div className={styles.actions}>
            {SELF.map((s) => (
              <Button key={s.value} variant="secondary" size="sm" onClick={() => send({ selfAssessment: s.value })} disabled={pending}>
                {s.label}
              </Button>
            ))}
          </div>
        </Callout>
      )}

      {locked && (
        <div className={styles.result}>
          {done ? (
            <Badge tone={scoreTone(item.score)}>
              {item.selfAssessment ? SELF.find((s) => s.value === item.selfAssessment)?.label : t('setPractice.score')} · {formatScore(item.score)}/10
            </Badge>
          ) : (
            <Badge tone="neutral">{t('common.notAnswered')}</Badge>
          )}
          <Solution item={item} />
        </div>
      )}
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

  if (initialLoading) return <PageLoader label={t('setPractice.loading')} />;
  if (error && !attempt) {
    return getErrorStatus(error) === 404 ? (
      <EmptyState title={t('setPractice.notFoundTitle')} description={t('setPractice.notFoundText')} action={<Button to="/groups">{t('group.yourGroups')}</Button>} />
    ) : (
      <ErrorState title={t('setPractice.failed')} error={error} onRetry={reload} />
    );
  }

  const firstOpen = attempt.items.findIndex((item) => !answered(item));
  const index = current ?? (firstOpen === -1 ? 0 : firstOpen);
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
    try {
      const next = await startSetAttempt(attempt.setId, {});
      setCurrent(null);
      navigate(`/practice/${next.id}`);
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  const allDone = firstOpen === -1;
  return (
    <div className={styles.page}>
      <Button to={setLink} variant="ghost" size="sm" icon={ArrowLeft} className={styles.back}>
        {t('setPractice.backToSet')}
      </Button>
      <header className={styles.header}>
        <p className={styles.eyebrow}>{finished ? t('setPractice.results') : t('setPractice.practising')}</p>
        <h1 className={styles.title}>{attempt.setTitle}</h1>
      </header>

      {finished && (
        <section className={styles.summary} aria-label={t('setPractice.result')}>
          <p className={styles.bigScore}>
            {formatScore(attempt.totalScore)}
            <span>/10</span>
          </p>
          <p className={styles.muted}>
            {t('setPractice.summary', { done: attempt.answeredCount, total: attempt.itemCount })}
          </p>
          <div className={styles.actions}>
            <Button icon={RotateCcw} onClick={again}>
              {t('setPractice.again')}
            </Button>
            <Button variant="secondary" to={setLink}>
              {t('setPractice.backToSet')}
            </Button>
          </div>
        </section>
      )}

      <div className={styles.progressRow}>
        <span className={styles.position}>
          {t('common.questionOf', { number: index + 1, total: attempt.itemCount })}
        </span>
        <ProgressBar value={attempt.answeredCount} max={attempt.itemCount} label={t('setPractice.answered')} valueText={t('common.answeredOf', { done: attempt.answeredCount, total: attempt.itemCount })} className={styles.progress} />
      </div>
      <nav aria-label={t('header.questions')} className={styles.dots}>
        <ol>
          {attempt.items.map((item, i) => (
            <li key={item.index}>
              <button
                type="button"
                className={cx(styles.dot, answered(item) && styles[`dot-${scoreTone(item.score)}`], i === index && styles.dotCurrent)}
                aria-current={i === index ? 'step' : undefined}
                aria-label={answered(item) ? t('setPractice.dotScored', { number: i + 1, score: formatScore(item.score) }) : t('common.questionNumber', { number: i + 1 })}
                onClick={() => setCurrent(i)}
              >
                {i + 1}
              </button>
            </li>
          ))}
        </ol>
      </nav>

      <ItemView
        key={`${attempt.id}-${index}`}
        attempt={attempt}
        index={index}
        onAnswered={(next) => {
          setCurrent(index); // stay on the question to show the feedback
          setData(next);
        }}
      />

      <div className={styles.nav}>
        <Button variant="secondary" icon={ArrowLeft} onClick={() => setCurrent(Math.max(0, index - 1))} disabled={index === 0}>
          {t('common.previous')}
        </Button>
        {!finished && (
          <Button variant={allDone ? 'primary' : 'ghost'} icon={Flag} onClick={() => (allDone ? finish() : setConfirmFinish(true))} loading={pending}>
            {t('setPractice.finish')}
          </Button>
        )}
        <Button variant="secondary" iconRight={ArrowRight} onClick={() => setCurrent(Math.min(attempt.itemCount - 1, index + 1))} disabled={index >= attempt.itemCount - 1}>
          {t('common.next')}
        </Button>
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
