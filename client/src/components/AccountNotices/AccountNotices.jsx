import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, MailWarning, ScrollText, Send } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import { acceptTerms, resendVerification } from '@/services/authEmail.service';
import { getErrorMessage } from '@/utils/errors';
import { Trans, useT } from '@/i18n';
import styles from './AccountNotices.module.scss';

/**
 * R3-B: banners at the top of the signed-in app: unconfirmed email address (with "Resend") and the
 * one-time notice about the Terms / Privacy Policy for accounts that have not accepted the current version.
 */
export function AccountNotices() {
  const t = useT();
  const { user, replaceUser } = useAuth();
  const toast = useToast();
  const [sending, setSending] = useState(false);
  const [accepting, setAccepting] = useState(false);

  if (!user || user.offline) return null;
  const unverified = user.emailVerified === false || Boolean(user.pendingEmail);
  const termsNotice = user.termsUpToDate === false;
  if (!unverified && !termsNotice) return null;

  const resend = async () => {
    setSending(true);
    try {
      const sentTo = await resendVerification();
      toast.success(t('notices.resent', { email: sentTo }));
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setSending(false);
    }
  };

  const accept = async () => {
    setAccepting(true);
    try {
      replaceUser(await acceptTerms());
    } catch (error) {
      setAccepting(false);
      toast.error(getErrorMessage(error));
    }
  };

  return (
    <div className={styles.stack}>
      {unverified && (
        <section className={styles.notice} aria-label={t('notices.emailConfirmation')}>
          <MailWarning className={styles.icon} aria-hidden="true" />
          <p className={styles.text}>
            {user.pendingEmail ? (
              <>
                <Trans k="notices.confirmNew" values={{ newEmail: user.pendingEmail, email: user.email }} components={{ link: <Link to="/account#email" /> }} />
              </>
            ) : (
              <>
                <Trans k="notices.confirmEmail" values={{ email: user.email }} />
              </>
            )}
          </p>
          <Button variant="secondary" size="sm" icon={Send} loading={sending} onClick={resend} className={styles.action}>
            {t('notices.resendLink')}
          </Button>
        </section>
      )}
      {termsNotice && (
        <section className={`${styles.notice} ${styles.info}`} aria-label={t('notices.termsAndPrivacy')}>
          <ScrollText className={styles.icon} aria-hidden="true" />
          <p className={styles.text}>
            <Trans k="notices.legalNotice" components={{ privacy: <Link to="/privacy" />, terms: <Link to="/terms" /> }} />
          </p>
          <Button size="sm" icon={Check} loading={accepting} onClick={accept} className={styles.action}>
            {t('notices.gotIt')}
          </Button>
        </section>
      )}
    </div>
  );
}
