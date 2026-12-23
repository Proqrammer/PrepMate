import { useContext, useEffect } from 'react';
import { Button } from '@/components/Button/Button';
import { LogoMark } from '@/components/Logo/Logo';
import { AuthWork } from './AuthWork';
import styles from './AuthSubmit.module.scss';

// Where each slide comes from: side, height above the button, turn; and its subject.
const SLIDES = [
  [-1, 96, -14, 1],
  [1, 128, 12, 3],
  [-1, 34, 10, 4],
  [1, 62, -12, 2],
];

/**
 * The button of these pages. While the server works it is the logo: the pill draws together to the notebook, and slides fly into it
 * until the answer is there. From here the app opens (utils/enterApp.js: `data-enter-mark`); after an error the pill is back.
 */
export function AuthSubmit({ busy, busyLabel, icon, children }) {
  const setWorking = useContext(AuthWork);
  useEffect(() => {
    if (!busy) return undefined;
    setWorking(true);
    return () => setWorking(false);
  }, [busy, setWorking]);

  return (
    <div className={styles.submit} data-busy={busy || undefined}>
      <Button type="submit" size="lg" fullWidth loading={busy} icon={icon} className={styles.button}>
        {children}
      </Button>
      <div className={styles.work} aria-hidden="true">
        {SLIDES.map(([side, height, turn, subject], index) => (
          <svg
            key={subject}
            className={styles.slide}
            style={{ '--side': side, '--height': `${-height}px`, '--turn': `${turn}deg`, '--index': index }}
            data-subject={subject}
            viewBox="0 0 64 42"
          >
            <path d="M8 9h22" className={styles.heading} />
            <path d="M8 19h26M8 26h22M8 33h25" />
            <rect x="41" y="16" width="16" height="19" rx="2" />
          </svg>
        ))}
        <LogoMark className={styles.mark} data-enter-mark="" />
      </div>
      <span role="status" className="visually-hidden">
        {busy ? busyLabel : ''}
      </span>
    </div>
  );
}
