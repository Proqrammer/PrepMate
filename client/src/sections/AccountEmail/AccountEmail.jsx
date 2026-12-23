import { useState } from 'react';
import { CircleCheck, MailPlus, MailWarning, Send, X } from 'lucide-react';
import { Badge } from '@/components/Badge/Badge';
import { Button } from '@/components/Button/Button';
import { Input } from '@/components/Input/Input';
import { PasswordInput } from '@/components/PasswordInput/PasswordInput';
import { Modal, ModalFooter } from '@/components/Modal/Modal';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import { cancelEmailChange, requestEmailChange, resendVerification } from '@/services/authEmail.service';
import { getErrorCode, getErrorMessage, getErrorStatus, getFieldErrors } from '@/utils/errors';
import { collectErrors, validateEmail } from '@/utils/validators';
import { SettingRow } from '@/sections/AccountSettings/SettingsCard';
import { Trans, useT } from '@/i18n';
import styles from './AccountEmail.module.scss';

function ChangeEmailDialog({ open, onClose, currentEmail }) {
  const t = useT();
  const { replaceUser } = useAuth();
  const toast = useToast();
  const [form, setForm] = useState({ newEmail: '', password: '' });
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const close = () => {
    setForm({ newEmail: '', password: '' });
    setErrors({});
    onClose();
  };

  const submit = async (event) => {
    event.preventDefault();
    const emailError = validateEmail(form.newEmail);
    const nextErrors = collectErrors({
      newEmail: emailError || (form.newEmail.trim().toLowerCase() === currentEmail ? t('accountEmail.sameEmail') : ''),
      password: form.password ? '' : t('accountEmail.enterPassword'),
    });
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;
    setSaving(true);
    try {
      const user = await requestEmailChange({ newEmail: form.newEmail.trim(), password: form.password });
      replaceUser(user);
      toast.success(t('accountEmail.linkSent', { email: user.pendingEmail }));
      close();
    } catch (error) {
      const code = getErrorCode(error);
      if (code === 'INVALID_PASSWORD' || getErrorStatus(error) === 403) setErrors({ password: t('accountEmail.wrongPassword') });
      else if (code === 'EMAIL_TAKEN') setErrors({ newEmail: t('accountEmail.taken') });
      else {
        const fieldErrors = getFieldErrors(error);
        if (Object.keys(fieldErrors).length) setErrors(fieldErrors);
        else toast.error(getErrorMessage(error));
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={close} title={t('accountEmail.changeTitle')} size="sm" dismissible={!saving}>
      <form className={styles.form} onSubmit={submit} noValidate>
        <p className={styles.help}>
          {t('accountEmail.changeText')}
        </p>
        <Input
          label={t('accountEmail.newEmail')}
          type="email"
          name="newEmail"
          autoComplete="email"
          inputMode="email"
          value={form.newEmail}
          onChange={(event) => setForm((f) => ({ ...f, newEmail: event.target.value }))}
          error={errors.newEmail}
          required
          data-autofocus
        />
        <PasswordInput
          label={t('accountEmail.yourPassword')}
          name="password"
          autoComplete="current-password"
          value={form.password}
          onChange={(event) => setForm((f) => ({ ...f, password: event.target.value }))}
          error={errors.password}
          required
        />
        <ModalFooter>
          <Button variant="secondary" onClick={close} disabled={saving}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" icon={Send} loading={saving}>
            {t('accountEmail.sendLink')}
          </Button>
        </ModalFooter>
      </form>
    </Modal>
  );
}

/** R3-B: Account → Email: confirmation status, resend, change (password + confirmation of the new address). */
export function AccountEmail() {
  const t = useT();
  const { user, replaceUser } = useAuth();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(null);
  if (!user) return null;

  const run = (name, action, success) => async () => {
    setBusy(name);
    try {
      const result = await action();
      if (result && typeof result === 'object') replaceUser(result);
      toast.success(typeof success === 'function' ? success(result) : success);
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setBusy(null);
    }
  };

  const verified = user.emailVerified !== false;
  return (
    <>
      <SettingRow
        label={user.email}
        hint={
          verified ? (
            <Badge tone="success" icon={CircleCheck}>
              {t('accountEmail.confirmed')}
            </Badge>
          ) : (
            <Badge tone="warning" icon={MailWarning}>
              {t('accountEmail.notConfirmed')}
            </Badge>
          )
        }
      >
        <div className={styles.end}>
          <Button variant="secondary" icon={MailPlus} onClick={() => setOpen(true)} disabled={Boolean(busy)}>
            {t('accountEmail.changeEmail')}
          </Button>
        </div>
      </SettingRow>

      {user.pendingEmail && (
        <div className={styles.notice} role="status">
          <p>
            <Trans k="accountEmail.waiting" values={{ email: user.pendingEmail }} />
          </p>
          <div className={styles.actions}>
            <Button variant="secondary" size="sm" icon={Send} loading={busy === 'resend'} disabled={Boolean(busy)} onClick={run('resend', resendVerification, (to) => t('accountEmail.newLinkSent', { email: to }))}>
              {t('notices.resendLink')}
            </Button>
            <Button variant="ghost" size="sm" icon={X} loading={busy === 'cancel'} disabled={Boolean(busy)} onClick={run('cancel', cancelEmailChange, t('accountEmail.changeCancelled'))}>
              {t('accountEmail.cancelChange')}
            </Button>
          </div>
        </div>
      )}

      {!verified && !user.pendingEmail && (
        <div className={styles.notice}>
          <p>{t('accountEmail.openLink')}</p>
          <div className={styles.actions}>
            <Button variant="secondary" size="sm" icon={Send} loading={busy === 'resend'} disabled={Boolean(busy)} onClick={run('resend', resendVerification, (to) => t('accountEmail.newLinkSent', { email: to }))}>
              {t('notices.resendLink')}
            </Button>
          </div>
        </div>
      )}

      <ChangeEmailDialog open={open} onClose={() => setOpen(false)} currentEmail={user.email} />
    </>
  );
}
