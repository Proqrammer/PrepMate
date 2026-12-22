import { useEffect, useState } from 'react';
import { CircleCheck, CircleX, Send } from 'lucide-react';
import { AuthShell } from '@/sections/AuthShell/AuthShell';
import { Button } from '@/components/Button/Button';
import { Spinner } from '@/components/Spinner/Spinner';
import { useAuth } from '@/hooks/useAuth';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useLinkToken } from '@/hooks/useLinkToken';
import { useToast } from '@/hooks/useToast';
import { resendVerification, verifyEmail } from '@/services/authEmail.service';
import { getErrorCode, getErrorMessage } from '@/utils/errors';
import { Trans, useT } from '@/i18n';
import styles from '@/pages/ForgotPassword/ForgotPassword.module.scss';

// One request per token for the page's lifetime (StrictMode runs effects twice; the link is single use).
const attempts = new Map();
const verifyOnce = (token) => {
  if (!attempts.has(token)) attempts.set(token, verifyEmail(token));
  return attempts.get(token);
};

/** R3-B: /verify-email?token=… — works signed in or not (the link may be opened on another device). */
export default function VerifyEmail() {
  const t = useT();
  useDocumentTitle(t('auth.verify.docTitle'));
  const token = useLinkToken();
  const { user, status, reloadUser } = useAuth();
  const toast = useToast();
  const [state, setState] = useState(token ? { phase: 'verifying' } : { phase: 'failed', code: 'VERIFY_LINK_INVALID' });
  const [sending, setSending] = useState(false);
  const signedIn = status === 'authenticated';

  useEffect(() => {
    if (!token) return undefined;
    let active = true;
    verifyOnce(token).then(
      (result) => {
        if (!active) return;
        setState({ phase: 'done', ...result });
        if (signedIn) reloadUser().catch(() => {});
      },
      (error) => active && setState({ phase: 'failed', code: getErrorCode(error), message: getErrorMessage(error) }),
    );
    return () => {
      active = false;
    };
  }, [token, signedIn, reloadUser]);

  const resend = async () => {
    setSending(true);
    try {
      const sentTo = await resendVerification();
      toast.success(t('auth.verify.sentAgain', { email: sentTo }));
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setSending(false);
    }
  };

  const next = signedIn ? (
    <Button to="/dashboard" size="lg" fullWidth>
      {t('common.goToSubjects')}
    </Button>
  ) : (
    <Button to="/login" size="lg" fullWidth>
      {t('header.logIn')}
    </Button>
  );

  if (state.phase === 'verifying') {
    return (
      <AuthShell title={t('auth.verify.title')}>
        <div className={styles.status}>
          <Spinner showLabel label={t('auth.checkingLink')} />
        </div>
      </AuthShell>
    );
  }

  if (state.phase === 'done') {
    return (
      <AuthShell title={state.emailChanged ? t('auth.verify.changed') : t('auth.verify.confirmed')}>
        <div className={styles.stack}>
          <div className={`${styles.status} ${styles.ok}`} role="status">
            <CircleCheck aria-hidden="true" />
            <p>
              {state.emailChanged ? (
                <>
                  <Trans k="auth.verify.changedText" values={{ email: state.email }} />
                </>
              ) : (
                <>
                  <Trans k="auth.verify.confirmedText" values={{ email: state.email }} />
                </>
              )}
            </p>
          </div>
          {next}
        </div>
      </AuthShell>
    );
  }

  const alreadyDone = signedIn && user?.emailVerified && !user?.pendingEmail;
  const canResend = signedIn && !alreadyDone;
  return (
    <AuthShell
      title={alreadyDone ? t('auth.verify.already') : t('auth.verify.invalidTitle')}
      subtitle={
        alreadyDone
          ? t('auth.verify.nothingToDo')
          : state.code === 'EMAIL_TAKEN'
            ? state.message
            : t('auth.verify.invalidText')
      }
    >
      <div className={styles.stack}>
        <div className={`${styles.status} ${alreadyDone ? styles.ok : styles.bad}`}>{alreadyDone ? <CircleCheck aria-hidden="true" /> : <CircleX aria-hidden="true" />}</div>
        {canResend && (
          <Button variant="secondary" size="lg" fullWidth icon={Send} loading={sending} onClick={resend}>
            {t('auth.verify.sendNew')}
          </Button>
        )}
        {!signedIn && <p className={styles.note}>{t('auth.verify.loginHint')}</p>}
        {next}
      </div>
    </AuthShell>
  );
}
