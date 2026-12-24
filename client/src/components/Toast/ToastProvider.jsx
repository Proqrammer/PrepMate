import { useCallback, useMemo, useRef, useState } from 'react';
import { ToastContext } from '@/context/ToastContext';
import { Toast } from './Toast';
import { useT } from '@/i18n';
import styles from './Toast.module.scss';

const MAX_TOASTS = 4;
const DURATIONS = { success: 4500, info: 5000, error: 7000 };

export function ToastProvider({ children }) {
  const t = useT();
  const [toasts, setToasts] = useState([]);
  const [pointed, setPointed] = useState(false);
  const [focused, setFocused] = useState(false);
  const nextId = useRef(1);
  // The last message took the pointer and the focus with it: no "leave" event tells it.
  if (!toasts.length && (pointed || focused)) {
    setPointed(false);
    setFocused(false);
  }

  const dismiss = useCallback((id) => {
    setToasts((list) => list.filter((toast) => toast.id !== id));
  }, []);

  const show = useCallback((message, { tone = 'info', duration } = {}) => {
    const id = nextId.current++;
    setToasts((list) => [...list, { id, message, tone, duration: duration ?? DURATIONS[tone] ?? 5000 }].slice(-MAX_TOASTS));
    return id;
  }, []);

  const value = useMemo(
    () => ({
      show,
      dismiss,
      success: (message, options) => show(message, { ...options, tone: 'success' }),
      error: (message, options) => show(message, { ...options, tone: 'error' }),
      info: (message, options) => show(message, { ...options, tone: 'info' }),
    }),
    [show, dismiss],
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        className={styles.region}
        role="region"
        aria-label={t('common.notifications')}
        onPointerEnter={(event) => event.pointerType === 'mouse' && setPointed(true)}
        onPointerLeave={() => setPointed(false)}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
      >
        {toasts.map((toast) => (
          <Toast key={toast.id} toast={toast} paused={pointed || focused} onDismiss={dismiss} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}
