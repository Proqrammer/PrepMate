import { cx } from '@/utils/cx';
import styles from './Logo.module.scss';

/** The mark is a small round notebook: cover, spine, the P and a yellow mark. */
export function LogoMark({ className, ...rest }) {
  return (
    <svg className={cx(styles.mark, className)} viewBox="0 0 32 32" aria-hidden="true" focusable="false" {...rest}>
      <circle cx="16" cy="16" r="16" className={styles.markBg} />
      <path d="M8 2.144a16 16 0 0 0 0 27.712z" className={styles.markSpine} />
      <path d="M11.5 8.5h7.2c3.4 0 5.8 2.2 5.8 5.3s-2.4 5.3-5.8 5.3h-3.2v4.4h-4zM15.500 12v3.600h2.900c1.200 0 2-.7 2-1.800s-.8-1.800-2-1.800z" fillRule="evenodd" className={styles.markLetter} />
      <circle cx="23.500" cy="23.500" r="3" className={styles.markDot} />
    </svg>
  );
}

/** `data-logo-mark`: the place where a flying logo lands (utils/splash.js, utils/enterApp.js). */
export function Logo({ className }) {
  return (
    <span className={cx(styles.logo, className)}>
      <LogoMark data-logo-mark="" />
      <span className={styles.word}>PrepMate</span>
    </span>
  );
}
