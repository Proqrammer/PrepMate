import { useState } from 'react';
import { Copy, Link2Off, RefreshCw } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { ConfirmDialog } from '@/components/ConfirmDialog/ConfirmDialog';
import { Select } from '@/components/Select/Select';
import { useToast } from '@/hooks/useToast';
import { createInvite, revokeInvite } from '@/services/groups.service';
import { formatDateTime } from '@/utils/formatDate';
import { getErrorMessage } from '@/utils/errors';
import { inviteLink } from '@/utils/groups';
import { t, useT } from '@/i18n';
import styles from './Groups.module.scss';

const EXPIRY = [
  { value: '', get label() { return t('invite.expiry.never'); } },
  { value: '1', get label() { return t('invite.expiry.days', { count: 1 }); } },
  { value: '7', get label() { return t('invite.expiry.days', { count: 7 }); } },
  { value: '30', get label() { return t('invite.expiry.days', { count: 30 }); } },
];

/** Owner only: the group's invite link (copy, new link with optional expiry, revoke). */
export function InviteCard({ group, onChange }) {
  const t = useT();
  const toast = useToast();
  const [expiry, setExpiry] = useState('');
  const [pending, setPending] = useState(null);
  const [confirmRevoke, setConfirmRevoke] = useState(false);
  const invite = group.invite;
  const link = invite ? inviteLink(invite.code) : '';
  const usable = invite && !invite.expired;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      toast.success(t('invite.copied'));
    } catch {
      toast.info(t('invite.copyManually', { link }));
    }
  };

  const renew = async () => {
    setPending('renew');
    try {
      const next = await createInvite(group.id, { expiresInDays: expiry ? Number(expiry) : null });
      onChange({ ...group, invite: next });
      toast.success(t('invite.created'));
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setPending(null);
    }
  };

  const revoke = async () => {
    setPending('revoke');
    try {
      await revokeInvite(group.id);
      onChange({ ...group, invite: null });
      toast.success(t('invite.revoked'));
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setPending(null);
      setConfirmRevoke(false);
    }
  };

  return (
    <section className={styles.invite} aria-labelledby="invite-title">
      <h2 id="invite-title" className={styles.sectionTitle}>
        {t('invite.title')}
      </h2>
      {usable ? (
        <>
          <p className={styles.code} aria-label={t('invite.codeLabel', { code: invite.code.split('').join(' ') })}>
            {invite.code}
          </p>
          <p className={styles.link}>{link}</p>
          <p className={styles.muted}>
            {invite.expiresAt ? t('invite.validUntil', { date: formatDateTime(invite.expiresAt) }) : t('invite.noExpiry')}{' '}
            {t('invite.anyone', { count: group.memberLimit })}
          </p>
          <div className={styles.row}>
            <Button icon={Copy} size="sm" onClick={copy}>
              {t('invite.copyLink')}
            </Button>
            <Button icon={Link2Off} size="sm" variant="ghost" onClick={() => setConfirmRevoke(true)}>
              {t('invite.revoke')}
            </Button>
          </div>
        </>
      ) : (
        <p className={styles.muted}>{invite?.expired ? t('invite.expired') : t('invite.none')}</p>
      )}
      <div className={styles.row}>
        <Select label={t('invite.newLink')} hideLabel size="sm" options={EXPIRY} value={expiry} onChange={(e) => setExpiry(e.target.value)} />
        <Button icon={RefreshCw} size="sm" variant="secondary" onClick={renew} loading={pending === 'renew'}>
          {usable ? t('invite.replaceLink') : t('invite.createLink')}
        </Button>
      </div>
      <ConfirmDialog
        open={confirmRevoke}
        title={t('invite.revokeTitle')}
        message={t('invite.revokeText')}
        confirmLabel={t('invite.revokeLink')}
        pending={pending === 'revoke'}
        onConfirm={revoke}
        onCancel={() => setConfirmRevoke(false)}
      />
    </section>
  );
}
