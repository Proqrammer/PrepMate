import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { KeyRound, LinkIcon } from 'lucide-react';
import { AuthShell } from '@/sections/AuthShell/AuthShell';
import { PasswordInput } from '@/components/PasswordInput/PasswordInput';
import { Button } from '@/components/Button/Button';
import { Callout } from '@/components/Callout/Callout';
import { Spinner } from '@/components/Spinner/Spinner';
import { useAuth } from '@/hooks/useAuth';
import { useLinkToken } from '@/hooks/useLinkToken';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { checkResetToken, resetPassword } from '@/services/authEmail.service';
import { getErrorCode, getErrorMessage, getFieldErrors } from '@/utils/errors';
import { collectErrors, validatePassword } from '@/utils/validators';
import { useT } from '@/i18n';
import styles from '@/pages/ForgotPassword/ForgotPassword.module.scss';

/** R3-B: /reset-password?token=… from the email (see useLinkToken). */
export default function ResetPassword() {
  const t = useT();
  useDocumentTitle(t('auth.reset.title'));
  const token = useLinkToken();
  const navigate = useNavigate();
  const { status, logout } = useAuth();
  const [check, setCheck] = useState(token ? 'checking' : 'invalid');
  const [form, setForm] = useState({ password: '', confirm: '' });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!token) return undefined;
    let active = true;
    checkResetToken(token)
      .then((valid) => active && setCheck(valid ? 'valid' : 'invalid'))
      // Offline / server problem: let the student try; the submit gives the real answer.
      .catch(() => active && setCheck('valid'));
    return () => {
      active = false;
    };
  }, [token]);

  const update = (field) => (event) => {
    setForm((current) => ({ ...current, [field]: event.target.value }));
    if (errors[field]) setErrors((current) => ({ ...current, [field]: '' }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const nextErrors = collectErrors({
      password: validatePassword(form.password),
      confirm: form.confirm === form.password ? '' : t('auth.reset.mismatch'),
    });
    setErrors(nextErrors);
    setFormError('');
    if (Object.keys(nextErrors).length) return;
    setSaving(true);
    try {
      await resetPassword({ token, password: form.password });
      // Every session was ended on the server; end this one too, then log in with the new password.
      if (status === 'authenticated') await logout().catch(() => {});
      navigate('/login', { replace: true, state: { notice: t('auth.reset.done') } });
    } catch (error) {
      setSaving(false);
      if (getErrorCode(error) === 'RESET_LINK_INVALID') {
        setCheck('invalid');
        return;
      }
      const fieldErrors = getFieldErrors(error);
      if (fieldErrors.password) setErrors({ password: fieldErrors.password });
      else setFormError(getErrorMessage(error));
    }
  };

  if (check === 'checking') {
    return (
      <AuthShell title={t('auth.reset.title')}>
        <div className={styles.status}>
          <Spinner showLabel label={t('auth.checkingLink')} />
        </div>
      </AuthShell>
    );
  }

  if (check === 'invalid') {
    return (
      <AuthShell
        title={t('auth.reset.invalidTitle')}
        subtitle={t('auth.reset.invalidText')}
        footer={<Link to="/login">{t('auth.backToLogin')}</Link>}
      >
        <div className={styles.stack}>
          <div className={`${styles.status} ${styles.bad}`}>
            <LinkIcon aria-hidden="true" />
          </div>
          <Button to="/forgot-password" size="lg" fullWidth>
            {t('auth.reset.sendNew')}
          </Button>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell title={t('auth.reset.title')} subtitle={t('auth.reset.subtitle')} footer={<Link to="/login">{t('auth.backToLogin')}</Link>}>
      <form className={styles.stack} onSubmit={handleSubmit} noValidate>
        {formError && (
          <Callout tone="danger" role="alert">
            {formError}
          </Callout>
        )}
        <PasswordInput
          label={t('auth.reset.newPassword')}
          name="password"
          autoComplete="new-password"
          value={form.password}
          onChange={update('password')}
          error={errors.password}
          hint={t('auth.register.passwordHint')}
          required
          autoFocus
        />
        <PasswordInput
          label={t('auth.reset.repeat')}
          name="confirm"
          autoComplete="new-password"
          value={form.confirm}
          onChange={update('confirm')}
          error={errors.confirm}
          required
        />
        <Button type="submit" size="lg" fullWidth loading={saving} icon={KeyRound}>
          {t('auth.reset.save')}
        </Button>
      </form>
    </AuthShell>
  );
}
