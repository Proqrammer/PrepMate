import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { UserPlus } from 'lucide-react';
import { AuthShell } from '@/sections/AuthShell/AuthShell';
import { Input } from '@/components/Input/Input';
import { PasswordInput } from '@/components/PasswordInput/PasswordInput';
import { Select } from '@/components/Select/Select';
import { Button } from '@/components/Button/Button';
import { Callout } from '@/components/Callout/Callout';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { languageOptions } from '@/utils/languages';
import { getErrorMessage, getErrorStatus, getFieldErrors } from '@/utils/errors';
import { collectErrors, validateEmail, validateName, validatePassword } from '@/utils/validators';
import { Trans, useLanguage, useT } from '@/i18n';
import styles from './Register.module.scss';

const VALIDATORS = { name: validateName, email: validateEmail, password: validatePassword };

export default function Register() {
  const t = useT();
  useDocumentTitle(t('auth.register.docTitle'));
  const { register } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const from = location.state?.from || '/dashboard';

  const [form, setForm] = useState({ name: '', email: '', password: '', preferredLanguage: null, acceptTerms: false });
  // Follows the interface language until the student picks another one.
  const uiLanguage = useLanguage();
  const headingLanguage = form.preferredLanguage ?? uiLanguage;
  const [errors, setErrors] = useState({});
  const [touched, setTouched] = useState({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const update = (field) => (event) => {
    const value = event.target.value;
    setForm((current) => ({ ...current, [field]: value }));
    if (touched[field] && VALIDATORS[field]) {
      setErrors((current) => ({ ...current, [field]: VALIDATORS[field](value) }));
    }
  };

  const handleBlur = (field) => () => {
    if (!VALIDATORS[field] || !form[field]) return;
    setTouched((current) => ({ ...current, [field]: true }));
    setErrors((current) => ({ ...current, [field]: VALIDATORS[field](form[field]) }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const nextErrors = collectErrors({
      name: validateName(form.name),
      email: validateEmail(form.email),
      password: validatePassword(form.password),
      // R3-B: required for new accounts
      acceptTerms: form.acceptTerms ? '' : t('auth.register.acceptRequired'),
    });
    setErrors(nextErrors);
    setTouched({ name: true, email: true, password: true });
    setFormError('');
    if (Object.keys(nextErrors).length) return;

    setSubmitting(true);
    try {
      await register({
        name: form.name.trim(),
        email: form.email.trim(),
        password: form.password,
        preferredLanguage: headingLanguage,
        uiLanguage,
        acceptTerms: true,
      });
      toast.success(t('auth.register.ready'));
      navigate(from, { replace: true });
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
      subtitle={t('auth.register.subtitle')}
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
          onBlur={handleBlur('name')}
          error={errors.name}
          maxLength={80}
          required
        />
        <Input
          label={t('common.email')}
          type="email"
          name="email"
          autoComplete="email"
          inputMode="email"
          value={form.email}
          onChange={update('email')}
          onBlur={handleBlur('email')}
          error={errors.email}
          hint={errors.email ? undefined : t('auth.register.emailHint')}
          required
        />
        <PasswordInput
          label={t('common.password')}
          name="password"
          autoComplete="new-password"
          value={form.password}
          onChange={update('password')}
          onBlur={handleBlur('password')}
          error={errors.password}
          hint={t('auth.register.passwordHint')}
          required
        />
        <Select
          label={t('common.languageForHeadings')}
          name="preferredLanguage"
          value={headingLanguage}
          onChange={update('preferredLanguage')}
          options={languageOptions()}
          hint={t('auth.register.languageHint')}
        />
        {/* R3-B: terms + privacy (links open in a new tab so the form keeps its values) */}
        <div className={styles.terms}>
          <label className={styles.check}>
            <input
              type="checkbox"
              name="acceptTerms"
              checked={form.acceptTerms}
              onChange={(event) => {
                const checked = event.target.checked;
                setForm((current) => ({ ...current, acceptTerms: checked }));
                if (checked) setErrors((current) => ({ ...current, acceptTerms: '' }));
              }}
              aria-invalid={errors.acceptTerms ? true : undefined}
              aria-describedby={errors.acceptTerms ? 'accept-terms-error terms-age' : 'terms-age'}
              required
            />
            <span>
              <Trans k="auth.register.agree" components={{ terms: <Link to="/terms" target="_blank" rel="noopener" />, privacy: <Link to="/privacy" target="_blank" rel="noopener" /> }} />
            </span>
          </label>
          <p id="terms-age" className={styles.termsHint}>
            {t('auth.register.age')}
          </p>
          {errors.acceptTerms && (
            <p id="accept-terms-error" className={styles.termsError} role="alert">
              {errors.acceptTerms}
            </p>
          )}
        </div>
        <Button type="submit" size="lg" fullWidth loading={submitting} icon={UserPlus}>
          {t('auth.register.submit')}
        </Button>
        <p className={styles.note}>
          {t('auth.register.privacyNote')}
        </p>
      </form>
    </AuthShell>
  );
}
