import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { MailCheck, Send } from 'lucide-react';
import { AuthShell } from '@/sections/AuthShell/AuthShell';
import { Input } from '@/components/Input/Input';
import { Button } from '@/components/Button/Button';
import { Callout } from '@/components/Callout/Callout';
import { useAuth } from '@/hooks/useAuth';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { requestPasswordReset } from '@/services/authEmail.service';
import { getSiteInfo } from '@/services/siteInfo.service';
import { getErrorMessage } from '@/utils/errors';
import { validateEmail } from '@/utils/validators';
import { Trans, useT } from '@/i18n';
import styles from './ForgotPassword.module.scss';

/** R3-B: "Forgot password?" — asks for a reset link. The answer never says whether the address has an account. */
export default function ForgotPassword() {
  const t = useT();
  useDocumentTitle(t('auth.forgot.docTitle'));
  const location = useLocation();
  const { user } = useAuth();
  const [email, setEmail] = useState(location.state?.email ?? user?.email ?? '');
  const [error, setError] = useState('');
  const [formError, setFormError] = useState('');
  const [sending, setSending] = useState(false);
  const [sentTo, setSentTo] = useState(null);
  const [delivery, setDelivery] = useState(null);

  useEffect(() => {
    getSiteInfo()
      .then((site) => setDelivery(site.mailDelivery))
      .catch(() => {});
  }, []);

  const handleSubmit = async (event) => {
    event.preventDefault();
    const message = validateEmail(email);
    setError(message);
    setFormError('');
    if (message) return;
    setSending(true);
    try {
      await requestPasswordReset(email.trim());
      setSentTo(email.trim());
    } catch (requestError) {
      setFormError(getErrorMessage(requestError));
    } finally {
      setSending(false);
    }
  };

  if (sentTo) {
    return (
      <AuthShell
        title={t('auth.forgot.sentTitle')}
        subtitle={t('auth.forgot.sentSubtitle')}
        footer={<Link to="/login">{t('auth.backToLogin')}</Link>}
      >
        <div className={styles.stack}>
          <div className={styles.sent}>
            <MailCheck aria-hidden="true" />
            <p>
              <Trans k="auth.forgot.sentTo" values={{ email: sentTo }} />
            </p>
          </div>
          <ul className={styles.tips}>
            <li>{t('auth.forgot.checkSpam')}</li>
            <li>{t('auth.forgot.checkAddress')}</li>
          </ul>
          {delivery === 'outbox' && (
            <Callout tone="info" title={t('auth.noMailServer')}>
              {t('auth.forgot.outboxNote')}
            </Callout>
          )}
          <Button variant="secondary" fullWidth onClick={() => setSentTo(null)}>
            {t('auth.forgot.otherAddress')}
          </Button>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title={t('auth.forgot.title')}
      subtitle={t('auth.forgot.subtitle')}
      footer={
        <>
          <Trans k="auth.forgot.remembered" components={{ link: <Link to="/login" /> }} />
        </>
      }
    >
      <form className={styles.stack} onSubmit={handleSubmit} noValidate>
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
          value={email}
          onChange={(event) => {
            setEmail(event.target.value);
            if (error) setError('');
          }}
          error={error}
          required
          autoFocus
        />
        <Button type="submit" size="lg" fullWidth loading={sending} icon={Send}>
          {t('auth.forgot.send')}
        </Button>
      </form>
    </AuthShell>
  );
}
