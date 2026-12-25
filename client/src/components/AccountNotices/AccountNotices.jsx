import { useId, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Check, ChevronDown, MailWarning, ScrollText, Send } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import { acceptTerms, resendVerification } from '@/services/authEmail.service';
import { cx } from '@/utils/cx';
import { getErrorMessage } from '@/utils/errors';
import { Trans, useT } from '@/i18n';
import styles from './AccountNotices.module.scss';

const DAY_MS = 24 * 60 * 60 * 1000;

/** One quiet line: what it is about and the action. The full explanation opens under it. */
function Notice({ icon: Icon, label, short, action, tone, children }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const detailsId = useId();
  return (
    <section className={cx(styles.notice, styles[tone])} aria-label={label}>
      <Icon className={styles.icon} aria-hidden="true" />
      <p className={styles.short}>{short}</p>
      <div className={styles.actions}>
        <button type="button" className={styles.more} aria-expanded={open} aria-controls={detailsId} onClick={() => setOpen((value) => !value)}>
          {t('notices.details')}
          <ChevronDown aria-hidden="true" />
        </button>
        {action}
      </div>
      <p id={detailsId} className={styles.details} hidden={!open}>
        {children}
      </p>
    </section>
  );
}

/**
 * R3-B: lines at the top of the signed-in app: unconfirmed email address (with "Resend") and the
 * one-time notice about the Terms / Privacy Policy for accounts that have not accepted the current version.
 */
export function AccountNotices() {
  const t = useT();
  const { user, replaceUser } = useAuth();
  const toast = useToast();
  const { pathname } = useLocation();
  const [joinedToday] = useState(() => Date.now() - new Date(user?.createdAt ?? 0).getTime() < DAY_MS);
  const [sending, setSending] = useState(false);
  const [accepting, setAccepting] = useState(false);

  if (!user || user.offline) return null;
  // Not on the first day and not over a question: later on the list of subjects, and always on the account page.
  const goodMoment = pathname === '/account' || (pathname === '/dashboard' && !joinedToday);
  const unverified = goodMoment && (user.emailVerified === false || Boolean(user.pendingEmail));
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
        <Notice
          icon={MailWarning}
          tone="warning"
          label={t('notices.emailConfirmation')}
          short={<Trans k="notices.emailShort" values={{ email: user.pendingEmail || user.email }} />}
          action={
            <Button variant="secondary" size="sm" icon={Send} loading={sending} onClick={resend}>
              {t('notices.resendLink')}
            </Button>
          }
        >
          {user.pendingEmail ? (
            <Trans k="notices.confirmNew" values={{ newEmail: user.pendingEmail, email: user.email }} components={{ link: <Link to="/account#email" /> }} />
          ) : (
            <Trans k="notices.confirmEmail" values={{ email: user.email }} />
          )}
        </Notice>
      )}
      {termsNotice && (
        <Notice
          icon={ScrollText}
          tone="info"
          label={t('notices.termsAndPrivacy')}
          short={<strong>{t('notices.legalShort')}</strong>}
          action={
            <Button variant="secondary" size="sm" icon={Check} loading={accepting} onClick={accept}>
              {t('notices.gotIt')}
            </Button>
          }
        >
          <Trans k="notices.legalNotice" components={{ privacy: <Link to="/privacy" />, terms: <Link to="/terms" /> }} />
        </Notice>
      )}
    </div>
  );
}
