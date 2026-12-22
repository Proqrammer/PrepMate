import { CircleAlert, RefreshCw } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { getErrorMessage } from '@/utils/errors';
import { cx } from '@/utils/cx';
import { t, useT } from '@/i18n';
import styles from './ErrorState.module.scss';

/** Inline error panel with an optional retry action. Accepts an error object or a message. */
export function ErrorState({ title = t('errorState.title'), error, message, onRetry, className }) {
  const t = useT();
  const text = message ?? getErrorMessage(error);
  return (
    <div className={cx(styles.error, className)} role="alert">
      <span className={styles.icon} aria-hidden="true">
        <CircleAlert />
      </span>
      <div className={styles.content}>
        <h2 className={styles.title}>{title}</h2>
        <p className={styles.message}>{text}</p>
      </div>
      {onRetry && (
        <Button variant="secondary" icon={RefreshCw} onClick={onRetry} className={styles.retry}>
          {t('common.tryAgain')}
        </Button>
      )}
    </div>
  );
}
