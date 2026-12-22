import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { LogIn } from 'lucide-react';
import { AuthShell } from '@/sections/AuthShell/AuthShell';
import { Input } from '@/components/Input/Input';
import { PasswordInput } from '@/components/PasswordInput/PasswordInput';
import { Button } from '@/components/Button/Button';
import { Callout } from '@/components/Callout/Callout';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { getErrorMessage, getErrorStatus } from '@/utils/errors';
import { collectErrors, validateEmail } from '@/utils/validators';
import { Trans, useT } from '@/i18n';
import styles from './Login.module.scss';

export default function Login() {
  const t = useT();
  useDocumentTitle(t('header.logIn'));
  const { login } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const from = location.state?.from || '/dashboard';

  const [form, setForm] = useState({ email: '', password: '' });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const update = (field) => (event) => {
    setForm((current) => ({ ...current, [field]: event.target.value }));
    if (errors[field]) setErrors((current) => ({ ...current, [field]: '' }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const nextErrors = collectErrors({
      email: validateEmail(form.email),
      password: form.password ? '' : t('auth.login.passwordRequired'),
    });
    setErrors(nextErrors);
    setFormError('');
    if (Object.keys(nextErrors).length) return;

    setSubmitting(true);
    try {
      const user = await login({ email: form.email.trim(), password: form.password });
      toast.success(t('auth.login.welcomeToast', { name: user.name.split(' ')[0] }));
      navigate(from, { replace: true });
    } catch (error) {
      setSubmitting(false);
      setFormError(
        getErrorStatus(error) === 401 ? getErrorMessage(error, t('auth.login.wrong')) : getErrorMessage(error),
      );
    }
  };

  return (
    <AuthShell
      title={t('auth.login.title')}
      subtitle={t('auth.login.subtitle')}
      footer={
        <>
          <Trans k="auth.login.newHere" components={{ link: <Link to="/register" state={location.state} /> }} />
        </>
      }
    >
      <form className={styles.form} onSubmit={handleSubmit} noValidate>
        {/* R3-B: e.g. "Your password was changed" after a reset */}
        {location.state?.notice && !formError && (
          <Callout tone="success" role="status">
            {location.state.notice}
          </Callout>
        )}
        {formError && (
          <Callout tone="danger" role="alert">
            {formError}
          </Callout>
        )}
        <Input
          label={t('common.email')}
          type="email"
          name="email"
          autoComplete="email"
          inputMode="email"
          value={form.email}
          onChange={update('email')}
          error={errors.email}
          required
        />
        <PasswordInput
          label={t('common.password')}
          name="password"
          autoComplete="current-password"
          value={form.password}
          onChange={update('password')}
          error={errors.password}
          required
        />
        {/* R3-B */}
        <p className={styles.forgot}>
          <Link to="/forgot-password" state={form.email.trim() ? { email: form.email.trim() } : undefined}>
            {t('auth.login.forgot')}
          </Link>
        </p>
        <Button type="submit" size="lg" fullWidth loading={submitting} icon={LogIn}>
          {t('header.logIn')}
        </Button>
      </form>
    </AuthShell>
  );
}
