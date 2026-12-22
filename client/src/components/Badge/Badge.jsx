import { cx } from '@/utils/cx';
import styles from './Badge.module.scss';

/** tone: neutral | primary | accent | success | warning | danger | info | teal */
export function Badge({ tone = 'neutral', size = 'md', icon: Icon, children, className, ...rest }) {
  return (
    <span className={cx(styles.badge, styles[tone], styles[size], className)} {...rest}>
      {Icon && <Icon className={styles.icon} aria-hidden="true" />}
      {children}
    </span>
  );
}
