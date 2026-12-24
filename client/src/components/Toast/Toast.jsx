import { useCallback, useEffect, useRef, useState } from 'react';
import { CircleAlert, CircleCheck, Info, X } from 'lucide-react';
import { cx } from '@/utils/cx';
import { EXIT_MS } from '@/utils/motion';
import { useT } from '@/i18n';
import styles from './Toast.module.scss';

const ICONS = { success: CircleCheck, error: CircleAlert, info: Info };
const LEAST_MS = 2000; // after the pointer has left, there is still time to read

/** One message. It waits while `paused` (somebody points at it or has the focus in it), then moves away and is removed. */
export function Toast({ toast, paused, onDismiss }) {
  const t = useT();
  const [leaving, setLeaving] = useState(false);
  const left = useRef(toast.duration);
  const Icon = ICONS[toast.tone] ?? Info;
  const leave = useCallback(() => setLeaving(true), []);

  useEffect(() => {
    if (paused || leaving) return undefined;
    const start = Date.now();
    const timer = window.setTimeout(leave, left.current);
    return () => {
      window.clearTimeout(timer);
      left.current = Math.max(LEAST_MS, left.current - (Date.now() - start));
    };
  }, [paused, leaving, leave]);

  useEffect(() => {
    if (!leaving) return undefined;
    const timer = window.setTimeout(() => onDismiss(toast.id), EXIT_MS);
    return () => window.clearTimeout(timer);
  }, [leaving, onDismiss, toast.id]);

  return (
    <div className={cx(styles.toast, styles[toast.tone], leaving && styles.leaving)} role={toast.tone === 'error' ? 'alert' : 'status'}>
      <Icon className={styles.icon} aria-hidden="true" />
      <p className={styles.message}>{toast.message}</p>
      <button type="button" className={styles.dismiss} onClick={leave} aria-label={t('common.dismissNotification')}>
        <X aria-hidden="true" />
      </button>
    </div>
  );
}
