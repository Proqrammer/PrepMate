import { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Check, Crown, Hourglass, Play, SkipForward, Square, Trophy, Users, X, Zap } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { Callout } from '@/components/Callout/Callout';
import { ConfirmDialog } from '@/components/ConfirmDialog/ConfirmDialog';
import { EmptyState } from '@/components/EmptyState/EmptyState';
import { ErrorState } from '@/components/ErrorState/ErrorState';
import { PageHeader } from '@/components/PageHeader/PageHeader';
import { PageLoader } from '@/components/Spinner/Spinner';
import { Scoreboard } from '@/sections/QuizRoom/Scoreboard';
import { useRoomPolling } from '@/hooks/useRoomPolling';
import { useToast } from '@/hooks/useToast';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { answerRoom, closeRoom, joinRoom, nextRoomStep, startRoom } from '@/services/groups.service';
import { getErrorCode, getErrorMessage, getErrorStatus } from '@/utils/errors';
import { OPTION_LETTERS, ordinal, secondsLeft } from '@/utils/groups';
import { cx } from '@/utils/cx';
import { Trans, useT } from '@/i18n';
import styles from '@/sections/QuizRoom/QuizRoom.module.scss';

/** Re-renders every `ms` while `active` (for the countdowns). */
function useNow(active, ms = 250) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return undefined;
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [active, ms]);
  return now;
}

function Countdown({ seconds, total }) {
  const t = useT();
  const ratio = total ? Math.max(0, Math.min(1, seconds / total)) : 0;
  return (
    <div className={cx(styles.countdown, seconds <= 5 && styles.countdownLow)} role="timer" aria-live="off" aria-label={t('quiz.secondsLeft', { count: seconds })}>
      <span className={styles.countdownBar} aria-hidden="true">
        <span style={{ transform: `scaleX(${ratio})` }} />
      </span>
      <span className={styles.countdownValue}>
        <Hourglass aria-hidden="true" /> {seconds}
      </span>
    </div>
  );
}

function Distribution({ question }) {
  const t = useT();
  const max = Math.max(1, ...question.distribution);
  return (
    <ul className={styles.distribution} aria-label={t('quiz.distribution')}>
      {question.options.map((option, i) => {
        const count = question.distribution[i];
        const correct = i === question.correctOptionIndex;
        return (
          <li key={`${i}-${option}`} className={styles.distRow}>
            <span className={cx(styles.distLetter, correct && styles.distLetterCorrect)}>{OPTION_LETTERS[i]}</span>
            <span className={styles.distTrack}>
              <span className={cx(styles.distBar, correct && styles.distBarCorrect)} style={{ transform: `translateX(${Math.max(1, (count / max) * 100) - 100}%)` }} />
            </span>
            <span className={styles.distCount}>
              {count}
              <span className="visually-hidden">{correct ? t('quiz.correctOption') : ''}</span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

export default function QuizRoom() {
  const t = useT();
  const { roomId } = useParams();
  const toast = useToast();
  const { room, error, offset, apply, pollNow } = useRoomPolling(roomId);
  useDocumentTitle(room?.setTitle ? t('quiz.docTitle', { title: room.setTitle }) : t('quiz.liveQuiz'));
  const [pending, setPending] = useState([]); // names of the running actions: they can overlap
  const [confirmClose, setConfirmClose] = useState(false);
  const live = room?.status === 'question' || room?.status === 'reveal';
  const now = useNow(live);
  const left = room?.status === 'question' ? secondsLeft(room.question?.endsAt, offset, now) : 0;
  const autoLeft = room?.status === 'reveal' ? secondsLeft(room.autoAdvanceAt, offset, now) : 0;
  const zeroAsked = useRef(null);

  // When the local countdown reaches 0, ask the server right away (it owns the clock).
  useEffect(() => {
    if (room?.status !== 'question' || left > 0) return;
    const key = `${room.id}:${room.currentIndex}`;
    if (zeroAsked.current === key) return;
    zeroAsked.current = key;
    const id = setTimeout(pollNow, 1600);
    return () => clearTimeout(id);
  }, [room?.id, room?.status, room?.currentIndex, left, pollNow]);

  if (!room && !error) return <PageLoader label={t('quiz.connecting')} />;
  if (!room && error) {
    return getErrorStatus(error) === 404 ? (
      <EmptyState icon={Zap} title={t('quiz.notFoundTitle')} description={t('quiz.notFoundText')} action={<Button to="/groups">{t('group.yourGroups')}</Button>} />
    ) : (
      <ErrorState title={t('quiz.failed')} error={error} onRetry={pollNow} />
    );
  }

  const act = async (name, fn) => {
    setPending((names) => [...names, name]);
    try {
      apply(await fn());
      return true;
    } catch (err) {
      const code = getErrorCode(err);
      if (code === 'QUESTION_CLOSED' || code === 'ALREADY_ANSWERED') pollNow();
      toast.error(getErrorMessage(err));
      return false;
    } finally {
      setPending((names) => names.filter((other) => other !== name));
    }
  };

  const { you, question } = room;
  const groupLink = `/groups/${room.groupId}?tab=quizzes`;
  const myRow = room.scoreboard.find((r) => r.userId === you.userId);

  let body;
  if (room.status === 'lobby') {
    body = (
      <section className={cx(styles.panel, styles.centred)} aria-labelledby="lobby-title">
        <h2 id="lobby-title" className={styles.panelTitle}>
          {you.isHost ? t('quiz.youStart') : t('quiz.waitingFor', { name: room.host.name })}
        </h2>
        <p className={styles.muted}>
          {t('quiz.lobbyMeta', { count: room.questionCount, seconds: room.timePerQuestionSec })}
        </p>
        <p className={styles.joined} aria-live="polite">
          <Users aria-hidden="true" /> {t('quiz.joined', { count: room.participantCount, limit: room.maxParticipants })}
        </p>
        <ul className={styles.chips} role="list" aria-label={t('quiz.takingPart')}>
          {room.scoreboard.map((p) => (
            <li key={p.userId} className={cx(styles.chip, p.userId === you.userId && styles.chipYou)}>
              {p.userId === room.host.id && <Crown aria-label={t('quiz.host')} />}
              {p.name}
            </li>
          ))}
        </ul>
        {(!you.joined || you.isHost) && (
          <div className={styles.actions}>
            {!you.joined && (
              <Button size="lg" variant={you.isHost ? 'secondary' : 'primary'} icon={Zap} onClick={() => act('join', () => joinRoom(room.id))} loading={pending.includes('join')}>
                {t('quiz.join')}
              </Button>
            )}
            {you.isHost && (
              <Button size="lg" icon={Play} onClick={() => act('start', () => startRoom(room.id))} loading={pending.includes('start')}>
                {t('quiz.start')}
              </Button>
            )}
          </div>
        )}
      </section>
    );
  } else if (room.status === 'question' || room.status === 'reveal') {
    const reveal = room.status === 'reveal';
    const mine = you.answer;
    body = (
      <div className={cx(styles.play, reveal && styles.withBoard)}>
        <section className={styles.panel} aria-labelledby="q-title">
          <div className={styles.qHead}>
            <span className={styles.qCount}>
              {t('common.questionOf', { number: question.index + 1, total: room.questionCount })}
            </span>
            {reveal && <span className={styles.timeUp}>{t('quiz.answersClosed')}</span>}
          </div>
          {!reveal && <Countdown seconds={left} total={room.timePerQuestionSec} />}
          {question.topicTitle && <p className={styles.topic}>{question.topicTitle}</p>}
          <h2 id="q-title" className={styles.prompt}>
            {question.prompt}
          </h2>
          <div className={styles.optionGrid} role="group" aria-label={t('quiz.answers')}>
            {question.options.map((option, i) => {
              const chosen = mine?.optionIndex === i;
              const correct = reveal && question.correctOptionIndex === i;
              const wrong = reveal && chosen && !correct;
              return (
                <button
                  key={`${i}-${option}`}
                  type="button"
                  className={cx(styles.answer, styles[`answer${i % 4}`], chosen && styles.answerChosen, correct && styles.answerCorrect, wrong && styles.answerWrong, reveal && !correct && !chosen && styles.answerDim)}
                  disabled={reveal || Boolean(mine) || !you.joined || left <= 0 || pending.includes('answer')}
                  aria-pressed={chosen}
                  onClick={() => act('answer', () => answerRoom(room.id, { index: question.index, optionIndex: i }))}
                >
                  <span className={styles.answerLetter} aria-hidden="true">
                    {OPTION_LETTERS[i]}
                  </span>
                  <span className={styles.answerText}>{option}</span>
                  {correct && <Check aria-label={t('common.correctAnswer')} className={styles.answerIcon} />}
                  {wrong && <X aria-label={t('quiz.yourAnswerWrong')} className={styles.answerIcon} />}
                </button>
              );
            })}
          </div>
          <p className={cx(styles.status, reveal && mine && (mine.correct ? styles.statusRight : styles.statusWrong))} aria-live="polite">
            {!you.joined
              ? t('quiz.watching')
              : reveal
                ? mine
                  ? mine.correct
                    ? t('quiz.correctPoints', { count: mine.points })
                    : t('quiz.wrongPoints')
                  : t('quiz.noAnswerPoints')
                : mine
                  ? t('quiz.locked', { done: room.answeredCount, total: room.participantCount })
                  : t('common.answeredOf', { done: room.answeredCount, total: room.participantCount })}
          </p>
          {!you.joined && (
            <Button className={styles.lateJoin} icon={Zap} onClick={() => act('join', () => joinRoom(room.id))} loading={pending.includes('join')}>
              {t('quiz.join')}
            </Button>
          )}
          {reveal && (
            <>
              <Distribution question={question} />
              {question.explanation && <Callout tone="info">{question.explanation}</Callout>}
            </>
          )}
          {you.isHost && (
            <div className={styles.actions}>
              {reveal ? (
                <Button
                  icon={SkipForward}
                  onClick={() => act('next', () => nextRoomStep(room.id, { from: { status: 'reveal', index: question.index } }))}
                  loading={pending.includes('next')}
                >
                  {question.index + 1 < room.questionCount ? t('quiz.nextQuestion') : t('quiz.showFinal')}
                </Button>
              ) : (
                <Button
                  variant="secondary"
                  icon={SkipForward}
                  onClick={() => act('next', () => nextRoomStep(room.id, { from: { status: 'question', index: question.index } }))}
                  loading={pending.includes('next')}
                >
                  {t('quiz.closeNow')}
                </Button>
              )}
            </div>
          )}
          {reveal && <p className={styles.muted}>{t(you.isHost ? 'quiz.autoNextHost' : 'quiz.autoNext', { count: autoLeft })}</p>}
        </section>
        {reveal && <Scoreboard rows={room.scoreboard} youId={you.userId} showLast limit={10} />}
      </div>
    );
  } else {
    const podium = room.scoreboard.slice(0, 3);
    body = (
      <>
        <section className={cx(styles.panel, styles.centred)} aria-labelledby="final-title">
          <span className={styles.trophy} aria-hidden="true">
            <Trophy />
          </span>
          <h2 id="final-title" className={styles.panelTitle}>
            {t('quiz.finalResults')}
          </h2>
          {myRow && (
            <p className={styles.youResult}>
              <Trans k="quiz.youFinished" values={{ rank: ordinal(myRow.rank), count: myRow.score, correct: myRow.correct, total: room.questionCount }} />
            </p>
          )}
          {podium.length > 0 && (
            <ol className={styles.podium}>
              {podium.map((r) => (
                <li key={r.userId} className={cx(styles.podiumStep, styles[`podium${r.rank}`])}>
                  <span className={styles.podiumRank}>{ordinal(r.rank)}</span>
                  <span className={styles.podiumName}>{r.name}</span>
                  <span className={styles.podiumScore}>{t('quiz.pointsShort', { count: r.score })}</span>
                </li>
              ))}
            </ol>
          )}
        </section>
        <Scoreboard rows={room.scoreboard} youId={you.userId} title={t('quiz.allPlayers')} />
      </>
    );
  }

  return (
    <div className={styles.page}>
      <PageHeader
        back={{ to: groupLink, label: t('group.backToGroup') }}
        title={room.setTitle || t('quiz.quiz')}
        meta={you.isHost ? t('quiz.hostedByYou') : t('quiz.hostedBy', { name: room.host.name })}
        actions={
          you.isHost &&
          room.status !== 'finished' && (
            <Button variant="secondary" icon={Square} onClick={() => setConfirmClose(true)}>
              {t('quiz.end')}
            </Button>
          )
        }
      />
      {error && <Callout tone="warning">{t('quiz.reconnecting', { error: getErrorMessage(error) })}</Callout>}
      {body}
      <ConfirmDialog
        open={confirmClose}
        title={t('quiz.endTitle')}
        message={t('quiz.endText')}
        confirmLabel={t('quiz.end')}
        pending={pending.includes('close')}
        onConfirm={async () => {
          if (await act('close', () => closeRoom(room.id))) setConfirmClose(false);
        }}
        onCancel={() => setConfirmClose(false)}
      />
    </div>
  );
}
