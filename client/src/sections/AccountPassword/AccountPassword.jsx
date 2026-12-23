import { useState } from 'react';
import { KeyRound } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { Modal, ModalFooter } from '@/components/Modal/Modal';
import { NewPasswordInput } from '@/components/PasswordInput/NewPasswordInput';
import { PasswordInput } from '@/components/PasswordInput/PasswordInput';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import { changePassword } from '@/services/auth.service';
import { getErrorCode, getErrorMessage, getFieldErrors } from '@/utils/errors';
import { collectErrors, validatePassword } from '@/utils/validators';
import { SettingRow } from '@/sections/AccountSettings/SettingsCard';
import { useT } from '@/i18n';
import styles from '@/sections/AccountEmail/AccountEmail.module.scss';

const EMPTY = { currentPassword: '', newPassword: '', repeat: '' };

function ChangePasswordDialog({ open, onClose }) {
  const t = useT();
  const { replaceUser } = useAuth();
  const toast = useToast();
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const close = () => {
    setForm(EMPTY);
    setErrors({});
    onClose();
  };
  const field = (name) => ({
    name,
    value: form[name],
    error: errors[name],
    onChange: (event) => {
      setForm((current) => ({ ...current, [name]: event.target.value }));
      if (errors[name]) setErrors((current) => ({ ...current, [name]: '' }));
    },
    required: true,
  });

  const submit = async (event) => {
    event.preventDefault();
    const nextErrors = collectErrors({
      currentPassword: form.currentPassword ? '' : t('account.password.enterCurrent'),
      newPassword: validatePassword(form.newPassword),
      repeat: form.repeat === form.newPassword ? '' : t('auth.reset.mismatch'),
    });
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;
    setSaving(true);
    try {
      replaceUser(await changePassword(form));
      toast.success(t('account.password.changed'));
      close();
    } catch (error) {
      const fieldErrors = getErrorCode(error) === 'INVALID_PASSWORD' ? { currentPassword: t('accountEmail.wrongPassword') } : getFieldErrors(error);
      if (Object.keys(fieldErrors).length) setErrors(fieldErrors);
      else toast.error(getErrorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={close} title={t('account.password.change')} size="sm" dismissible={!saving}>
      <form className={styles.form} onSubmit={submit} noValidate>
        <PasswordInput label={t('account.password.current')} autoComplete="current-password" {...field('currentPassword')} data-autofocus />
        <NewPasswordInput label={t('auth.reset.newPassword')} {...field('newPassword')} />
        <PasswordInput label={t('auth.reset.repeat')} autoComplete="new-password" {...field('repeat')} />
        <ModalFooter>
          <Button variant="secondary" onClick={close} disabled={saving}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" icon={KeyRound} loading={saving}>
            {t('auth.reset.save')}
          </Button>
        </ModalFooter>
      </form>
    </Modal>
  );
}

/** Account → Profile, in the card of the login: a new password, for which the present one is needed. */
export function AccountPassword() {
  const t = useT();
  const [open, setOpen] = useState(false);
  return (
    <>
      <SettingRow label={t('common.password')} hint={t('account.password.hint')}>
        <div className={styles.end}>
          <Button variant="secondary" icon={KeyRound} onClick={() => setOpen(true)}>
            {t('account.password.change')}
          </Button>
        </div>
      </SettingRow>
      <ChangePasswordDialog open={open} onClose={() => setOpen(false)} />
    </>
  );
}
