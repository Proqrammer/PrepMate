import { CircleAlert, CircleCheck, Info, X } from 'lucide-react';
import { cx } from '@/utils/cx';
import { useT } from '@/i18n';
import styles from './Toast.module.scss';

const ICONS = { success: CircleCheck, error: CircleAlert, info: Info };

export function Toast({ toast, onDismiss }) {
  const t = useT();
  const Icon = ICONS[toast.tone] ?? Info;
  return (
    <div className={cx(styles.toast, styles[toast.tone])} role={toast.tone === 'error' ? 'alert' : 'status'}>
      <Icon className={styles.icon} aria-hidden="true" />
      <p className={styles.message}>{toast.message}</p>
      <button type="button" className={styles.dismiss} onClick={() => onDismiss(toast.id)} aria-label={t('common.dismissNotification')}>
        <X aria-hidden="true" />
      </button>
    </div>
  );
}
