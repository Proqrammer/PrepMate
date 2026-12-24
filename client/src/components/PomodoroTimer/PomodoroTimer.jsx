import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Pause, Play, RotateCcw, Settings2, SkipForward, Timer, X } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { Glider } from '@/components/Glider/Glider';
import { Select } from '@/components/Select/Select';
import { usePomodoro } from '@/hooks/usePomodoro';
import { listSubjects } from '@/services/subjects.service';
import { formatClock, PHASE_LABELS } from '@/utils/pomodoro';
import { cx } from '@/utils/cx';
import { useT } from '@/i18n';
import styles from './PomodoroTimer.module.scss';

const PHASES = ['focus', 'short', 'long'];
const RING = 2 * Math.PI * 54;

/** Compact Pomodoro timer for the app header (W2-B #12b): a button with the time + a popover panel. */
export function PomodoroTimer() {
  const t = useT();
  const pomodoro = usePomodoro();
  const { state, remaining, settings, lastCompleted, pending } = pomodoro;
  const [open, setOpen] = useState(false);
  const [subjects, setSubjects] = useState(null);
  const wrapRef = useRef(null);
  const buttonRef = useRef(null);
  const panelId = useId();
  const titleId = useId();
  const location = useLocation();
  const active = state.status !== 'idle';
  const clock = formatClock(remaining);

  const close = useCallback((focusButton = true) => {
    setOpen(false);
    if (focusButton) buttonRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event) => {
      if (event.key === 'Escape') close();
    };
    const onPointer = (event) => {
      if (!wrapRef.current?.contains(event.target)) close(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer);
    };
  }, [open, close]);

  // Subjects for the optional link; preselect the subject page the student is on.
  useEffect(() => {
    if (!open || subjects) return undefined;
    const controller = new AbortController();
    listSubjects({ signal: controller.signal })
      .then((list) => setSubjects(list))
      .catch(() => setSubjects([]));
    return () => controller.abort();
  }, [open, subjects]);

  const currentSubjectId = location.pathname.match(/^\/subjects\/([a-f\d]{24})/i)?.[1] ?? null;
  const { setSubject } = pomodoro;
  useEffect(() => {
    if (!open || !subjects || state.status !== 'idle' || state.subjectId || !currentSubjectId) return;
    const match = subjects.find((s) => s.id === currentSubjectId);
    if (match) setSubject(match.id, match.name);
  }, [open, subjects, currentSubjectId, state.status, state.subjectId, setSubject]);

  const left = Math.min(1, Math.max(0, remaining / (state.durationMs || 1)));

  const announcement = lastCompleted ? t('timer.phaseFinished', { phase: PHASE_LABELS[lastCompleted.phase] }) : '';

  const cycleInSet = state.cycle % settings.longBreakEvery;
  const dots = Array.from({ length: settings.longBreakEvery }, (_, i) => i < cycleInSet || (state.phase === 'long' && cycleInSet === 0));

  return (
    <div className={styles.wrap} ref={wrapRef}>
      <button
        ref={buttonRef}
        type="button"
        className={cx(styles.trigger, active && styles.active, styles[state.phase], state.status === 'paused' && styles.paused)}
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={active ? t(state.status === 'paused' ? 'timer.triggerPaused' : 'timer.triggerRunning', { phase: PHASE_LABELS[state.phase], time: clock }) : t('timer.title')}
        onClick={() => setOpen((value) => !value)}
      >
        <Timer aria-hidden="true" />
        {active && <span className={styles.clock}>{clock}</span>}
      </button>
      <span className="visually-hidden" role="status" aria-live="polite">
        {announcement}
      </span>

      {open && (
        <div id={panelId} className={styles.panel} role="dialog" aria-modal="false" aria-labelledby={titleId}>
          <div className={styles.panelHead}>
            <h2 id={titleId} className={styles.panelTitle}>
              {t('timer.title')}
            </h2>
            <button type="button" className={styles.close} onClick={() => close()} aria-label={t('timer.close')}>
              <X aria-hidden="true" />
            </button>
          </div>

          <div className={styles.phases} role="group" aria-label={t('timer.phase')}>
            <Glider on="[aria-pressed='true']" watch={state.phase} />
            {PHASES.map((phase) => (
              <button
                key={phase}
                type="button"
                className={cx(styles.phase, state.phase === phase && styles.phaseActive)}
                aria-pressed={state.phase === phase}
                disabled={state.status !== 'idle' && state.phase !== phase}
                onClick={() => pomodoro.choosePhase(phase)}
              >
                {PHASE_LABELS[phase]}
              </button>
            ))}
          </div>

          {/* The ring empties while the phase runs. */}
          <div className={cx(styles.dial, styles[state.phase])}>
            <svg viewBox="0 0 120 120" aria-hidden="true">
              <circle cx="60" cy="60" r="54" className={styles.ringTrack} />
              <circle cx="60" cy="60" r="54" className={styles.ringLeft} strokeDasharray={RING} strokeDashoffset={RING * (1 - left)} />
            </svg>
            <div className={styles.dialText}>
              <p className={styles.bigClock} aria-hidden="true">
                {clock}
              </p>
              <p className={styles.status}>{state.status === 'running' ? t('timer.running') : state.status === 'paused' ? t('timer.paused') : t('timer.ready')}</p>
              <div className={styles.cycles} role="img" aria-label={t('timer.sessionOf', { number: cycleInSet + (state.phase === 'focus' ? 1 : 0), total: settings.longBreakEvery })}>
                {dots.map((done, i) => (
                  <span key={i} className={cx(styles.dot, done && styles.dotDone)} />
                ))}
              </div>
            </div>
          </div>

          <div className={styles.controls}>
            {state.status === 'running' ? (
              <Button icon={Pause} className={styles.main} onClick={pomodoro.pause}>
                {t('timer.pause')}
              </Button>
            ) : (
              <Button icon={Play} className={styles.main} onClick={pomodoro.start}>
                {state.status === 'paused' ? t('timer.resume') : t('timer.start')}
              </Button>
            )}
            <Button variant="secondary" icon={SkipForward} iconOnly onClick={pomodoro.skip} data-tip={t('timer.skip')}>
              {t('timer.skip')}
            </Button>
            <Button variant="secondary" icon={RotateCcw} iconOnly onClick={pomodoro.reset} disabled={!active && state.cycle === 0} data-tip={t('timer.reset')}>
              {t('timer.resetTimer')}
            </Button>
          </div>

          <Select
            label={t('timer.studying')}
            size="sm"
            value={state.subjectId ?? ''}
            onChange={(event) => {
              const subject = subjects?.find((s) => s.id === event.target.value);
              pomodoro.setSubject(subject?.id ?? null, subject?.name ?? null);
            }}
            options={[
              { value: '', label: t('timer.noSubject') },
              ...(state.subjectId && !subjects?.some((s) => s.id === state.subjectId) ? [{ value: state.subjectId, label: state.subjectName }] : []),
              ...(subjects ?? []).map((subject) => ({ value: subject.id, label: subject.name })),
            ]}
          />

          <p className={styles.note}>
            {t(state.subjectId ? 'timer.countsSubject' : 'timer.counts')}{pending > 0 && ` ${t('timer.waitingToSync', { count: pending })}`}
          </p>
          <Link to="/account#focus-timer" className={styles.settingsLink} onClick={() => close(false)}>
            <Settings2 aria-hidden="true" /> {t('timer.settingsLink', { focus: settings.focusMin, short: settings.shortBreakMin, long: settings.longBreakMin })}
          </Link>
        </div>
      )}
    </div>
  );
}
