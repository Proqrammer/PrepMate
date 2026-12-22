import { CircleAlert, CircleCheck, Info, TriangleAlert } from 'lucide-react';
import { cx } from '@/utils/cx';
import styles from './Callout.module.scss';

const ICONS = { info: Info, warning: TriangleAlert, danger: CircleAlert, success: CircleCheck };

/** Highlighted note. tone: info | warning | danger | success */
export function Callout({ tone = 'info', title, icon, children, className, role }) {
  const Icon = icon ?? ICONS[tone];
  return (
    <div className={cx(styles.callout, styles[tone], className)} role={role}>
      <Icon className={styles.icon} aria-hidden="true" />
      <div className={styles.body}>
        {title && <p className={styles.title}>{title}</p>}
        {children && <div className={styles.content}>{children}</div>}
      </div>
    </div>
  );
}
