import { useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';
import { cx } from '@/utils/cx';
import { useT } from '@/i18n';
import styles from './Modal.module.scss';

const supportsClosedBy = typeof HTMLDialogElement !== 'undefined' && 'closedBy' in HTMLDialogElement.prototype;

function isOutside(event, element) {
  const rect = element.getBoundingClientRect();
  return event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom;
}

/**
 * Modal built on the native <dialog> opened with showModal(): the browser provides the
 * inert background, focus containment, Escape handling and focus return to the invoker.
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
      {open && (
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
    </dialog>
  );
}

/** Action row of a modal: always visible at the bottom, also when the content scrolls. */
export function ModalFooter({ children, className }) {
  return <div className={cx(styles.footer, className)}>{children}</div>;
}
