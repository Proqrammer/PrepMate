import { memo, useEffect, useId, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { cx } from '@/utils/cx';
import { EXIT_MS } from '@/utils/motion';
import { useT } from '@/i18n';
import styles from './Modal.module.scss';

const supportsClosedBy = typeof HTMLDialogElement !== 'undefined' && 'closedBy' in HTMLDialogElement.prototype;

function isOutside(event, element) {
  const rect = element.getBoundingClientRect();
  return event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom;
}

/** Draws nothing new while the window closes: the page may already have forgotten what was in it. */
const WhileOpen = memo(({ render }) => render(), (_, next) => !next.open);
WhileOpen.displayName = 'WhileOpen';

/**
 * Modal built on the native <dialog> opened with showModal(): the browser provides the
 * inert background, focus containment, Escape handling and focus return to the invoker.
 * Closing takes a moment (EXIT_MS): the content stays in it, then it is removed; the page behind can be used at once.
 * Mark the element that should receive initial focus with `data-autofocus`.
 *
 * size: sm | md | lg | xl. `dismissible={false}` blocks Escape / outside clicks (e.g. while saving).
 */
export function Modal({ open, onClose, title, description, size = 'md', dismissible = true, children, className }) {
  const t = useT();
  const dialogRef = useRef(null);
  const pressedOutside = useRef(false);
  const titleId = useId();
  const descriptionId = useId();
  // What is drawn: a new number for every opening, so that no window starts with the content of the last one.
  const [shown, setShown] = useState({ open: false, round: 0, content: false });
  if (shown.open !== open) setShown({ open, round: shown.round + (open ? 1 : 0), content: open || shown.content });

  useEffect(() => {
    if (open || !shown.content) return undefined;
    const timer = window.setTimeout(() => setShown((now) => (now.open ? now : { ...now, content: false })), EXIT_MS);
    return () => window.clearTimeout(timer);
  }, [open, shown.content]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      const target = dialog.querySelector('[data-autofocus]');
      if (target) target.focus();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  const handleCancel = (event) => {
    // Keep React state as the source of truth for visibility.
    event.preventDefault();
    if (dismissible) onClose?.();
  };

  const handleNativeClose = () => {
    // The browser may close the dialog on its own (e.g. repeated Escape); sync state.
    if (open) onClose?.();
  };

  const handlePointerDown = (event) => {
    pressedOutside.current = event.target === dialogRef.current && isOutside(event, dialogRef.current);
  };

  const handlePointerUp = (event) => {
    if (supportsClosedBy || !dismissible) return;
    if (pressedOutside.current && event.target === dialogRef.current && isOutside(event, dialogRef.current)) {
      onClose?.();
    }
    pressedOutside.current = false;
  };

  return (
    <dialog
      ref={dialogRef}
      className={cx(styles.dialog, styles[size], className)}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      closedby={dismissible ? 'any' : 'none'}
      onCancel={handleCancel}
      onClose={handleNativeClose}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
    >
      {shown.content && (
        <WhileOpen
          key={shown.round}
          open={open}
          render={() => (
        <div className={styles.inner}>
          <header className={styles.header}>
            <div className={styles.headings}>
              <h1 id={titleId} className={styles.title}>
                {title}
              </h1>
              {description && (
                <p id={descriptionId} className={styles.description}>
                  {description}
                </p>
              )}
            </div>
            <button
              type="button"
              className={styles.close}
              onClick={onClose}
              disabled={!dismissible}
              aria-label={t('common.closeDialog')}
            >
              <X aria-hidden="true" />
            </button>
          </header>
          <div className={styles.body}>{children}</div>
        </div>
          )}
        />
      )}
    </dialog>
  );
}

/** Action row of a modal: always visible at the bottom, also when the content scrolls. */
export function ModalFooter({ children, className }) {
  return <div className={cx(styles.footer, className)}>{children}</div>;
}
