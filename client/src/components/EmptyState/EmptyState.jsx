import { cx } from '@/utils/cx';
import styles from './EmptyState.module.scss';

export function EmptyState({ icon: Icon, title, description, action, children, compact = false, className }) {
  return (
    <div className={cx(styles.empty, compact && styles.compact, className)}>
      {Icon && (
        <div className={styles.iconWrap} aria-hidden="true">
          <Icon className={styles.icon} />
        </div>
      )}
      <h2 className={styles.title}>{title}</h2>
      {description && <p className={styles.description}>{description}</p>}
      {children}
      {action && <div className={styles.action}>{action}</div>}
    </div>
  );
}
