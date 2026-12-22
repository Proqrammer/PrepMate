import { useEffect, useRef, useState } from 'react';
import { Timer } from 'lucide-react';
import { cx } from '@/utils/cx';
import { formatClock } from '@/utils/duration';
import { useT } from '@/i18n';
import styles from './ExamModeRunner.module.scss';

const ANNOUNCE_AT = [600, 300, 60, 30];

/**
 * Visible countdown to `deadline` (ms timestamp, server-synced via `offsetMs`). Calls `onExpire`
 * once at zero. Screen readers get a polite announcement at 10, 5 and 1 minute(s) and 30 s left,
 * not every second.
 */
export function Countdown({ deadline, offsetMs = 0, onExpire }) {
  const t = useT();
  const remainingNow = () => (deadline - (Date.now() + offsetMs)) / 1000;
  const [remaining, setRemaining] = useState(remainingNow);
  const [announcement, setAnnouncement] = useState('');
  const expiredRef = useRef(false);
  const announcedRef = useRef(new Set(ANNOUNCE_AT.filter((t) => remainingNow() <= t)));
  const onExpireRef = useRef(onExpire);
  useEffect(() => {
    onExpireRef.current = onExpire;
  }, [onExpire]);

  useEffect(() => {
    const tick = () => {
      const left = (deadline - (Date.now() + offsetMs)) / 1000;
      setRemaining(left);
      for (const threshold of ANNOUNCE_AT) {
        if (left <= threshold && !announcedRef.current.has(threshold)) {
          announcedRef.current.add(threshold);
          setAnnouncement(threshold >= 60 ? t('exam.minutesLeft', { count: threshold / 60 }) : t('quiz.secondsLeft', { count: threshold }));
        }
      }
      if (left <= 0 && !expiredRef.current) {
        expiredRef.current = true;
        onExpireRef.current?.();
      }
    };
    tick();
    const id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
  }, [deadline, offsetMs, t]);

  const tone = remaining <= 60 ? 'danger' : remaining <= 300 ? 'warning' : 'normal';
  return (
    <div className={cx(styles.countdown, styles[`countdown-${tone}`])}>
      <Timer aria-hidden="true" />
      <span className="visually-hidden">{t('exam.timeLeft')} </span>
      <span role="timer" aria-live="off" className={styles.clock}>
        {formatClock(remaining)}
      </span>
      <span className="visually-hidden" aria-live="polite">
        {announcement}
      </span>
    </div>
  );
}
