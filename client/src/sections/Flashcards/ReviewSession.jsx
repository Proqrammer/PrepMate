import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { CalendarClock, Check, EyeOff, RefreshCw, Undo2 } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { ErrorState } from '@/components/ErrorState/ErrorState';
import { ProgressBar } from '@/components/ProgressBar/ProgressBar';
import { PageLoader } from '@/components/Spinner/Spinner';
import { useToast } from '@/hooks/useToast';
import {
  answerFlashcard,
  getFlashcardQueue,
  undoFlashcardAnswer,
  updateFlashcard,
} from '@/services/flashcards.service';
import { useSubjectColour } from '@/hooks/useSubjects';
import { getErrorCode, getErrorMessage, getErrorStatus } from '@/utils/errors';
import { cx } from '@/utils/cx';
import { CardText } from './CardText';
import { CardReadAloud } from '@/components/ReadAloud/CardReadAloud'; // R3-B
import { KIND_LABELS, cardKind, formatDuration, shortDelay, spokenDelay, STATE_LABELS } from './flashcardUtils';
import { formatWith, t, Trans, useT } from '@/i18n';
import styles from './ReviewSession.module.scss';

const GRADES = [
  { rating: 1, key: 'again', get label() { return t('flashcards.grades.again'); }, tone: 'again' },
  { rating: 2, key: 'hard', get label() { return t('flashcards.grades.hard'); }, tone: 'hard' },
  { rating: 3, key: 'good', get label() { return t('flashcards.grades.good'); }, tone: 'good' },
  { rating: 4, key: 'easy', get label() { return t('flashcards.grades.easy'); }, tone: 'easy' },
];
const EMPTY_TALLY = { 1: 0, 2: 0, 3: 0, 4: 0 };
const TIME = { hour: '2-digit', minute: '2-digit' };

const isTypingTarget = (target) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));

/**
 * Study session (Anki-style): front → reveal → grade Again/Hard/Good/Easy. The server schedules
 * every answer and serves the queue; learning cards come back when they are due.
 * subjectId null = all subjects mixed. Keyboard: Space/Enter reveal (then Good), 1–4 grade, U undo.
 */
export function ReviewSession({ subjectId = null, showSubject = false, onExit, exitLabel = t('flashcards.session.back'), onActivity }) {
  const t = useT();
  const toast = useToast();
  const [status, setStatus] = useState('loading');
  const [loadError, setLoadError] = useState(null);
  const [queue, setQueue] = useState([]);
  const [meta, setMeta] = useState({ counts: { new: 0, learning: 0, review: 0, total: 0 }, laterToday: 0, nextDueAt: null, overLimit: null });
  const [refreshing, setRefreshing] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [tally, setTally] = useState(EMPTY_TALLY);
  const [timeMs, setTimeMs] = useState(0);
  const [last, setLast] = useState(null);
  const [announcement, setAnnouncement] = useState('');

  const requestId = useRef(0);
  const answeredAt = useRef(new Map());
  const shownAt = useRef(0);
  const frontRef = useRef(null);
  const answerRef = useRef(null);
  const summaryRef = useRef(null);
  const gradesRef = useRef(null);
  const gradedCard = useRef(null);
  const sessionRef = useRef(null);

  const current = queue[0] ?? null;
  const colour = useSubjectColour(current?.subject);
  const reviewed = tally[1] + tally[2] + tally[3] + tally[4];

  /** Fetches the queue; the card on screen stays first so a refresh never swaps it away. */
  const refresh = useCallback(
    async ({ initial = false } = {}) => {
      const id = ++requestId.current;
      const issuedAt = Date.now();
      try {
        const data = await getFlashcardQueue(subjectId, { limit: 100 });
        if (id !== requestId.current) return;
        const fresh = data.cards.filter((card) => !((answeredAt.current.get(card.id) ?? 0) > issuedAt));
        setQueue((previous) => {
          if (initial || !previous.length) return fresh;
          const [shown] = previous;
          return [shown, ...fresh.filter((card) => card.id !== shown.id)];
        });
        setMeta({ counts: data.counts, laterToday: data.laterToday, nextDueAt: data.nextDueAt, overLimit: data.overLimit });
        setStatus('ready');
      } catch (error) {
        if (id !== requestId.current) return;
        if (initial) {
          setLoadError(error);
          setStatus('error');
        } else {
          toast.error(getErrorMessage(error, t('flashcards.session.refreshFailed')));
        }
      } finally {
        if (id === requestId.current) setRefreshing(false);
      }
    },
    [subjectId, toast, t],
  );

  useEffect(() => {
    refresh({ initial: true });
  }, [refresh]);

  /** Refresh from an event handler: marks the queue as refreshing first so the summary does not flash. */
  const refetch = useCallback(() => {
    setRefreshing(true);
    return refresh();
  }, [refresh]);

  // A new card on screen: restart its timer and move focus to its front (read by screen readers).
  const currentId = current?.id;
  useEffect(() => {
    if (!currentId) return;
    shownAt.current = Date.now();
    frontRef.current?.focus({ preventScroll: true });
  }, [currentId]);

  const sessionShown = Boolean(currentId);
  useEffect(() => {
    if (!sessionShown) return;
    // Bring the session to the top of the screen (below the sticky app header).
    const element = sessionRef.current;
    if (!element) return;
    const top = element.getBoundingClientRect().top + window.scrollY - 88;
    if (Math.abs(window.scrollY - top) > 8) window.scrollTo({ top: Math.max(0, top) });
  }, [sessionShown]);

  const finished = status === 'ready' && !current && !refreshing;
  useEffect(() => {
    if (finished) summaryRef.current?.focus({ preventScroll: true });
  }, [finished]);

  const reveal = useCallback(() => {
    if (!current || revealed) return;
    setRevealed(true);
    setAnnouncement(t('flashcards.session.answerShown'));
    // Wait for the answer to render, then move focus to it.
    requestAnimationFrame(() => {
      answerRef.current?.focus({ preventScroll: true });
      const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      gradesRef.current?.scrollIntoView({ block: 'nearest', behavior: reduce ? 'auto' : 'smooth' });
    });
  }, [current, revealed, t]);

  const grade = useCallback(
    async (rating) => {
      if (!current || !revealed || submitting || gradedCard.current === current) return;
      const card = current;
      gradedCard.current = card;
      setSubmitting(true);
      try {
        const result = await answerFlashcard(card.id, rating, Date.now() - shownAt.current);
        answeredAt.current.set(card.id, Date.now());
        const spent = Math.min(Date.now() - shownAt.current, 15 * 60 * 1000);
        setTally((value) => ({ ...value, [rating]: value[rating] + 1 }));
        setTimeMs((value) => value + spent);
        setLast({ card, rating, spent });
        setQueue((items) => items.filter((item) => item.id !== card.id));
        setRevealed(false);
        const chosen = GRADES.find((g) => g.rating === rating);
        setAnnouncement(t('flashcards.session.nextReview', { grade: chosen.label, delay: spokenDelay(card.preview?.[chosen.key]?.label) }));
        if (result.leech) toast.info(t('flashcards.session.leechToast'));
        onActivity?.();
        refetch();
      } catch (error) {
        const code = getErrorCode(error);
        if (getErrorStatus(error) === 404 || code === 'CARD_SUSPENDED' || code === 'CARD_CHANGED') {
          // The card was deleted, suspended or answered elsewhere: skip it.
          setQueue((items) => items.filter((item) => item.id !== card.id));
          setRevealed(false);
          toast.info(code === 'CARD_CHANGED' ? t('flashcards.session.answeredElsewhere') : t('flashcards.session.gone'));
          refetch();
        } else {
          gradedCard.current = null;
          toast.error(getErrorMessage(error, t('exam.answerNotSaved')));
        }
      } finally {
        setSubmitting(false);
      }
    },
    [current, revealed, submitting, toast, refetch, onActivity, t],
  );

  const undo = useCallback(async () => {
    if (!last || submitting) return;
    setSubmitting(true);
    try {
      const card = await undoFlashcardAnswer(last.card.id);
      answeredAt.current.delete(card.id);
      setTally((value) => ({ ...value, [last.rating]: Math.max(0, value[last.rating] - 1) }));
      setTimeMs((value) => Math.max(0, value - last.spent));
      setQueue((items) => [{ ...card, subjectName: last.card.subjectName }, ...items.filter((item) => item.id !== card.id)]);
      setRevealed(false);
      setLast(null);
      setAnnouncement(t('flashcards.session.undone'));
      onActivity?.();
      refetch();
    } catch (error) {
      setLast(null);
      toast.error(getErrorMessage(error, t('flashcards.session.undoFailed')));
    } finally {
      setSubmitting(false);
    }
  }, [last, submitting, toast, refetch, onActivity, t]);

  const suspend = async () => {
    if (!current || submitting) return;
    const card = current;
    setSubmitting(true);
    try {
      await updateFlashcard(card.id, { suspended: true });
      setQueue((items) => items.filter((item) => item.id !== card.id));
      setRevealed(false);
      toast.success(t('flashcards.session.suspended'));
      onActivity?.();
      refetch();
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setSubmitting(false);
    }
  };

  // Layout effect: the listener is replaced in the same commit as the card it acts on, so a key press
  // can never reach a handler that still sees the previous (already answered) card.
  useLayoutEffect(() => {
    const onKeyDown = (event) => {
      if (event.defaultPrevented || event.altKey || event.metaKey || isTypingTarget(event.target)) return;
      if (document.querySelector('dialog[open]')) return;
      const key = event.key;
      if ((key === 'z' && event.ctrlKey) || ((key === 'u' || key === 'U') && !event.ctrlKey)) {
        if (last) {
          event.preventDefault();
          undo();
        }
        return;
      }
      if (event.ctrlKey || !current) return;
      const onControl = event.target instanceof HTMLElement && event.target.closest('button, a, summary');
      if (key === ' ' || key === 'Enter') {
        if (onControl) return; // let the focused button do its own action
        event.preventDefault();
        if (revealed) grade(3);
        else reveal();
      } else if (revealed && ['1', '2', '3', '4'].includes(key)) {
        event.preventDefault();
        grade(Number(key));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [current, revealed, last, grade, reveal, undo]);

  if (status === 'loading') return <PageLoader label={t('flashcards.session.preparing')} />;
  if (status === 'error') {
    return <ErrorState title={t('flashcards.session.failed')} error={loadError} onRetry={() => {
          setStatus('loading');
          refresh({ initial: true });
        }} />;
  }

  const remaining = meta.counts.total;
  const liveRegion = (
    <p className="visually-hidden" role="status" aria-live="polite">
      {announcement}
    </p>
  );

  if (!current) {
    if (refreshing) return <PageLoader label={t('flashcards.session.loadingNext')} />;
    const correct = reviewed - tally[1];
    const nextDue = meta.nextDueAt ? formatWith(TIME, new Date(meta.nextDueAt)) : null;
    const waiting = (meta.overLimit?.new ?? 0) + (meta.overLimit?.review ?? 0);
    return (
      <section className={styles.summary} aria-labelledby="review-summary-title">
        {liveRegion}
        <div className={styles.summaryIcon} aria-hidden="true">
          <Check />
        </div>
        <h2 id="review-summary-title" className={styles.summaryTitle} tabIndex={-1} ref={summaryRef}>
          {reviewed ? t('flashcards.session.complete') : t('flashcards.session.caughtUp')}
        </h2>
        <p className={styles.summaryText}>
          {reviewed
            ? t('flashcards.session.completeText')
            : t('flashcards.session.caughtUpText')}
        </p>

        {reviewed > 0 && (
          <dl className={styles.summaryStats}>
            <div>
              <dt>{t('flashcards.session.studied')}</dt>
              <dd>{reviewed}</dd>
            </div>
            <div>
              <dt>{t('flashcards.session.remembered')}</dt>
              <dd>
                {Math.round((correct / reviewed) * 100)}
                <small>%</small>
              </dd>
            </div>
            <div>
              <dt>{t('flashcards.session.time')}</dt>
              <dd>{formatDuration(timeMs)}</dd>
            </div>
          </dl>
        )}

        {reviewed > 0 && (
          <div className={styles.tally}>
            <div className={styles.tallyBar} aria-hidden="true">
              {GRADES.filter((g) => tally[g.rating]).map((g) => (
                <span key={g.rating} className={styles[`tone-${g.tone}`]} style={{ flexGrow: tally[g.rating] }} />
              ))}
            </div>
            <ul role="list" aria-label={t('flashcards.session.yourAnswers')}>
              {GRADES.map((g) => (
                <li key={g.rating} className={styles[`tone-${g.tone}`]}>
                  <span>{g.label}</span> <strong>{tally[g.rating]}</strong>
                </li>
              ))}
            </ul>
          </div>
        )}

        {(meta.laterToday > 0 || nextDue) && (
          <p className={styles.notice}>
            <CalendarClock aria-hidden="true" />
            {nextDue
              ? t('flashcards.session.nextAt', { time: nextDue })
              : t('flashcards.session.laterToday', { count: meta.laterToday })}
          </p>
        )}
        {waiting > 0 && (
          <p className={styles.notice}>
            <CalendarClock aria-hidden="true" />
            {t('flashcards.session.waiting', { count: waiting })}
          </p>
        )}

        <div className={styles.summaryActions}>
          {last && (
            <Button variant="ghost" icon={Undo2} onClick={undo} loading={submitting}>
              {t('flashcards.session.undoLast')}
            </Button>
          )}
          <Button variant="secondary" icon={RefreshCw} onClick={() => refetch()}>
            {t('flashcards.session.check')}
          </Button>
          {onExit && <Button onClick={onExit}>{exitLabel}</Button>}
        </div>
      </section>
    );
  }

  const kind = cardKind(current);
  const facts = [showSubject && current.subjectName, current.topicTitle].filter(Boolean);
  // Cards of the pile that show under the current one.
  const under = Math.min(2, Math.max(0, remaining - 1));
  return (
    <section ref={sessionRef} className={styles.session} data-subject={showSubject ? colour : undefined} aria-label={t('flashcards.session.label')} aria-busy={submitting}>
      {liveRegion}
      <div className={styles.top}>
        <p className={styles.counts} aria-label={t('flashcards.session.dueLabel', { new: meta.counts.new, learning: meta.counts.learning, review: meta.counts.review })}>
          <span className={styles.countNew}>
            <Trans k="flashcards.dueNew" values={{ count: meta.counts.new }} />
          </span>
          <span className={styles.countLearning}>
            <Trans k="flashcards.dueLearning" values={{ count: meta.counts.learning }} />
          </span>
          <span className={styles.countReview}>
            <Trans k="flashcards.dueReview" values={{ count: meta.counts.review }} />
          </span>
        </p>
        <div className={styles.topActions}>
          <Button variant="ghost" size="sm" icon={Undo2} onClick={undo} disabled={!last || submitting} aria-keyshortcuts="U">
            {t('flashcards.session.undo')}
          </Button>
          <Button variant="ghost" size="sm" icon={EyeOff} onClick={suspend} disabled={submitting}>
            {t('flashcards.session.suspend')}
          </Button>
          {onExit && (
            <Button variant="secondary" size="sm" onClick={onExit}>
              {t('flashcards.session.end')}
            </Button>
          )}
        </div>
      </div>
      <ProgressBar
        value={reviewed}
        max={Math.max(1, reviewed + remaining)}
        size="sm"
        valueText={t('flashcards.session.progress', { done: reviewed, left: remaining })}
      />

      <div className={cx(styles.pile, styles[`under${under}`])}>
        <article key={current.id} className={cx(styles.card, revealed && styles.turned)}>
          <div className={styles.cardMeta}>
            <span className={styles.cardTopic}>{facts.join(' · ')}</span>
            <span className={styles.cardKind}>
              {KIND_LABELS[kind]} · {STATE_LABELS[current.state]}
            </span>
          </div>

          <div ref={frontRef} tabIndex={-1} className={styles.face}>
            <h2 className="visually-hidden">{t('readAloud.cardQuestion')}</h2>
            <CardText text={current.front} className={cx(styles.front, kind === 'term' && styles.frontTerm)} />
          </div>

          {revealed && (
            <div ref={answerRef} tabIndex={-1} className={styles.answer} aria-labelledby="review-answer-label">
              <p id="review-answer-label" className={styles.answerLabel}>
                {t('readAloud.cardAnswer')}
              </p>
              <p className={styles.back}>{current.back}</p>
            </div>
          )}
          <div className={styles.listen}>
            <CardReadAloud card={current} revealed={revealed} />
          </div>
        </article>
      </div>

      {/* One place for the next step: show the answer, then grade it. */}
      <div className={styles.dock}>
        {revealed ? (
          <>
            <p className={styles.dockLabel} aria-hidden="true">
              {t('flashcards.session.howWell')}
            </p>
            <div ref={gradesRef} className={styles.grades} role="group" aria-label={t('flashcards.session.howWell')}>
              {GRADES.map((g) => {
                const label = current.preview?.[g.key]?.label;
                return (
                  <button
                    key={g.rating}
                    type="button"
                    className={cx(styles.grade, styles[`tone-${g.tone}`])}
                    onClick={() => grade(g.rating)}
                    disabled={submitting}
                    aria-keyshortcuts={String(g.rating)}
                    aria-label={t('flashcards.session.gradeLabel', { grade: g.label, delay: spokenDelay(label) })}
                  >
                    <span className={styles.gradeLabel}>{g.label}</span>
                    <span className={styles.gradeInterval}>{label ? shortDelay(label) : '—'}</span>
                    <kbd className={styles.gradeKey} aria-hidden="true">
                      {g.rating}
                    </kbd>
                  </button>
                );
              })}
            </div>
          </>
        ) : (
          <Button size="lg" fullWidth onClick={reveal} aria-keyshortcuts="Space">
            {t('flashcards.session.showAnswer')}
          </Button>
        )}
      </div>

      <p className={styles.shortcuts}>
        <Trans k="flashcards.session.shortcuts" />
      </p>
    </section>
  );
}
