import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { UserPlus } from 'lucide-react';
import { Checkbox } from '@/components/Checkbox/Checkbox';
import { AuthShell } from '@/sections/AuthShell/AuthShell';
import { AuthSubmit } from '@/sections/AuthShell/AuthSubmit';
import { Input } from '@/components/Input/Input';
import { EmailInput } from '@/components/EmailInput/EmailInput';
import { NewPasswordInput } from '@/components/PasswordInput/NewPasswordInput';
import { Callout } from '@/components/Callout/Callout';
import { useAuth } from '@/hooks/useAuth';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { waitingFiles } from '@/sections/StartFile/waitingFiles';
import { enterApp } from '@/utils/enterApp';
import { getErrorMessage, getErrorStatus, getFieldErrors } from '@/utils/errors';
import { collectErrors, validateEmail, validateName, validatePassword } from '@/utils/validators';
import { Trans, useLanguage, useT } from '@/i18n';
import styles from './Register.module.scss';

export default function Register() {
  const t = useT();
  useDocumentTitle(t('auth.register.docTitle'));
  const { register } = useAuth();
  const location = useLocation();

  const [form, setForm] = useState({ name: '', email: '', password: '', acceptTerms: false, confirmAge: false });
  // The language of the explanations begins as the interface language; it can be changed on the account page.
  const uiLanguage = useLanguage();
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const update = (field) => (event) => {
    const value = event.target.value;
    setForm((current) => ({ ...current, [field]: value }));
    // The fields for email and password check themselves while the student writes.
    if (errors[field]) setErrors((current) => ({ ...current, [field]: field === 'name' ? validateName(value) : '' }));
  };

  const toggle = (field) => (event) => {
    const checked = event.target.checked;
    setForm((current) => ({ ...current, [field]: checked }));
    if (checked) setErrors((current) => ({ ...current, [field]: '' }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const nextErrors = collectErrors({
      name: validateName(form.name),
      email: validateEmail(form.email),
      password: validatePassword(form.password),
      // R3-B: required for new accounts
      acceptTerms: form.acceptTerms ? '' : t('auth.register.acceptRequired'),
      confirmAge: form.confirmAge ? '' : t('auth.register.ageRequired'),
    });
    setErrors(nextErrors);
    setFormError('');
    if (Object.keys(nextErrors).length) return;

    setSubmitting(true);
    try {
      const account = {
        name: form.name.trim(),
        email: form.email.trim(),
        password: form.password,
        preferredLanguage: uiLanguage,
        uiLanguage,
        acceptTerms: true,
        confirmAge: true,
      };
      await register(account, enterApp);
    } catch (error) {
      setSubmitting(false);
      const status = getErrorStatus(error);
      if (status === 409) {
        setErrors((current) => ({
          ...current,
          email: getErrorMessage(error, t('auth.register.emailTaken')),
        }));
        return;
      }
      const fieldErrors = getFieldErrors(error);
      if (Object.keys(fieldErrors).length) {
        setErrors((current) => ({ ...current, ...fieldErrors }));
        return;
      }
      setFormError(getErrorMessage(error));
    }
  };

  return (
    <AuthShell
      title={t('auth.register.title')}
      subtitle={waitingFiles().length ? t('start.waiting', { name: waitingFiles()[0].name }) : t('auth.register.subtitle')}
      footer={
        <>
          <Trans k="auth.register.haveAccount" components={{ link: <Link to="/login" state={location.state} /> }} />
        </>
      }
    >
      <form className={styles.form} onSubmit={handleSubmit} noValidate>
        {formError && (
          <Callout tone="danger" role="alert">
            {formError}
          </Callout>
        )}
        <Input
          label={t('auth.register.fullName')}
          name="name"
          autoComplete="name"
          value={form.name}
          onChange={update('name')}
          onBlur={() => form.name && setErrors((current) => ({ ...current, name: validateName(form.name) }))}
          error={errors.name}
          maxLength={80}
          required
        />
        <EmailInput
          label={t('common.email')}
          value={form.email}
          onChange={update('email')}
          error={errors.email}
          hint={t('auth.register.emailHint')}
          required
        />
        <NewPasswordInput label={t('common.password')} value={form.password} onChange={update('password')} error={errors.password} required />
        {/* Terms and privacy (links open in a new tab so the form keeps its values), then the age */}
        <div className={styles.terms}>
          <label className={styles.check}>
            <Checkbox
              name="acceptTerms"
              checked={form.acceptTerms}
              onChange={toggle('acceptTerms')}
              aria-invalid={errors.acceptTerms ? true : undefined}
              aria-describedby={errors.acceptTerms ? 'accept-terms-error' : undefined}
              required
            />
            <span>
              <Trans k="auth.register.agree" components={{ terms: <Link to="/terms" target="_blank" rel="noopener" />, privacy: <Link to="/privacy" target="_blank" rel="noopener" /> }} />
            </span>
          </label>
          {errors.acceptTerms && (
            <p id="accept-terms-error" className={styles.termsError} role="alert">
              {errors.acceptTerms}
            </p>
          )}
          <label className={styles.check}>
            <Checkbox
              name="confirmAge"
              checked={form.confirmAge}
              onChange={toggle('confirmAge')}
              aria-invalid={errors.confirmAge ? true : undefined}
              aria-describedby={errors.confirmAge ? 'confirm-age-error' : undefined}
              required
            />
            <span>
              {t('auth.register.age')}
            </span>
          </label>
          {errors.confirmAge && (
            <p id="confirm-age-error" className={styles.termsError} role="alert">
              {errors.confirmAge}
            </p>
          )}
        </div>
        <AuthSubmit busy={submitting} busyLabel={t('auth.register.busy')} icon={UserPlus}>
          {t('auth.register.submit')}
        </AuthSubmit>
        <p className={styles.note}>
          {t('auth.register.privacyNote')}
        </p>
      </form>
    </AuthShell>
  );
}
