import { cx } from '@/utils/cx';
import styles from './Logo.module.scss';

export function Logo({ inverted = false, className }) {
  return (
    <span className={cx(styles.logo, inverted && styles.inverted, className)}>
      <svg className={styles.mark} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
        <rect width="32" height="32" rx="8" className={styles.markBg} />
        <path d="M9 8.5h8.2c3.4 0 5.8 2.2 5.8 5.3s-2.4 5.3-5.8 5.3H13v4.4H9z" className={styles.markLetter} />
        <circle cx="22.5" cy="22.5" r="3" className={styles.markDot} />
      </svg>
      <span className={styles.word}>PrepMate</span>
    </span>
  );
}
