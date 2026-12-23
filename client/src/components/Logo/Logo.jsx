import { cx } from '@/utils/cx';
import styles from './Logo.module.scss';

/** The mark is a drop of pool blue with the P. */
export function Logo({ className }) {
  return (
    <span className={cx(styles.logo, className)}>
      <svg className={styles.mark} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
        <circle cx="16" cy="16" r="16" className={styles.markBg} />
        <path d="M10.6 8h7.5c3.900 0 6.500 2.400 6.500 5.900s-2.600 5.900-6.500 5.900h-3.300V25h-4.200zM14.800 11.700v4.400h2.900c1.600 0 2.600-.800 2.600-2.200s-1-2.200-2.600-2.200z" transform="translate(16 16) scale(.86) translate(-16.7 -16.5)" fillRule="evenodd" className={styles.markLetter} />
      </svg>
      <span className={styles.word}>PrepMate</span>
    </span>
  );
}
