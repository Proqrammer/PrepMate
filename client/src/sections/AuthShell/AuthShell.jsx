import { cx } from '@/utils/cx';
import styles from './AuthShell.module.scss';

/**
 * The form of a login, registration or password page; AuthFrame stands around it.
 * `icon` and `tone` (ok | bad) show the result of a link above the title.
 */
export function AuthShell({ title, subtitle, icon: Icon, tone, children, footer }) {
  return (
    <div className={styles.main}>
      <div className={styles.head}>
        {Icon && (
          <span className={cx(styles.result, styles[tone])} aria-hidden="true">
            <Icon />
          </span>
        )}
        <h1 className={styles.title}>{title}</h1>
        {subtitle && <p className={styles.subtitle}>{subtitle}</p>}
      </div>
      {children}
      {footer && <div className={styles.footer}>{footer}</div>}
    </div>
  );
}
