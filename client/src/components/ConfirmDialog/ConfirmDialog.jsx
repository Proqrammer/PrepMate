import { CircleHelp, TriangleAlert } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { Modal, ModalFooter } from '@/components/Modal/Modal';
import { cx } from '@/utils/cx';
import { t } from '@/i18n';
import styles from './ConfirmDialog.module.scss';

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
  const Icon = tone === 'danger' ? TriangleAlert : CircleHelp;
  return (
    <Modal open={open} onClose={onCancel} title={title} size="sm" dismissible={!pending}>
      {message && (
        <div className={styles.message}>
          <span className={cx(styles.icon, tone === 'danger' && styles.danger)} aria-hidden="true">
            <Icon />
          </span>
          <p>{message}</p>
        </div>
      )}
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
