import { Button } from '@/components/Button/Button';
import { Modal, ModalFooter } from '@/components/Modal/Modal';
import { t } from '@/i18n';

/** Confirmation for destructive or important actions. Focus starts on the safe choice. */
export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = t('common.confirm'),
  cancelLabel = t('common.cancel'),
  tone = 'danger',
  pending = false,
  onConfirm,
  onCancel,
  children,
}) {
  return (
    <Modal open={open} onClose={onCancel} title={title} size="sm" dismissible={!pending}>
      {message && <p>{message}</p>}
      {children}
      <ModalFooter>
        <Button variant="secondary" onClick={onCancel} disabled={pending} data-autofocus>
          {cancelLabel}
        </Button>
        <Button variant={tone === 'danger' ? 'danger' : 'primary'} onClick={onConfirm} loading={pending}>
          {confirmLabel}
        </Button>
      </ModalFooter>
    </Modal>
  );
}
