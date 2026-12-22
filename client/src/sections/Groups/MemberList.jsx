import { useState } from 'react';
import { Crown, UserMinus, UserRoundCog } from 'lucide-react';
import { Badge } from '@/components/Badge/Badge';
import { Button } from '@/components/Button/Button';
import { ConfirmDialog } from '@/components/ConfirmDialog/ConfirmDialog';
import { useToast } from '@/hooks/useToast';
import { removeMember, transferOwnership } from '@/services/groups.service';
import { formatDate } from '@/utils/formatDate';
import { getErrorMessage } from '@/utils/errors';
import { useT } from '@/i18n';
import styles from './Groups.module.scss';

const initials = (name = '') =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');

/** Members (names only — emails are never shown). The owner can remove members and hand over ownership. */
export function MemberList({ group, onChange }) {
  const t = useT();
  const toast = useToast();
  const [action, setAction] = useState(null); // { kind: 'remove'|'transfer', member }
  const [pending, setPending] = useState(false);
  const isOwner = group.me.isOwner;

  const confirm = async () => {
    setPending(true);
    try {
      const next =
        action.kind === 'remove' ? await removeMember(group.id, action.member.userId) : await transferOwnership(group.id, action.member.userId);
      onChange(next);
      toast.success(action.kind === 'remove' ? t('members.removed', { name: action.member.name }) : t('members.ownerChanged', { name: action.member.name }));
      setAction(null);
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setPending(false);
    }
  };

  return (
    <section className={styles.stack} aria-labelledby="members-title">
      <div className={styles.spread}>
        <h2 id="members-title" className={styles.sectionTitle}>
          {t('group.tabs.members')}
        </h2>
        <span className={styles.muted}>
          {t('members.countOf', { count: group.memberCount, limit: group.memberLimit })}
        </span>
      </div>
      <ul className={styles.memberList}>
        {group.members.map((member) => (
          <li key={member.userId} className={styles.member}>
            <span className={styles.avatar} aria-hidden="true">
              {initials(member.name)}
            </span>
            <span className={styles.memberName}>
              {member.name}
              {member.isYou && ` ${t('leaderboard.you')}`}
              <span className={styles.pickTopic}>{t('members.joined', { date: formatDate(member.joinedAt) })}</span>
            </span>
            {member.role === 'owner' && (
              <Badge tone="accent" icon={Crown}>
                {t('groups.owner')}
              </Badge>
            )}
            {isOwner && !member.isYou && (
              <span className={styles.row}>
                <Button size="sm" variant="ghost" icon={UserRoundCog} iconOnly onClick={() => setAction({ kind: 'transfer', member })}>
                  {t('members.makeOwner', { name: member.name })}
                </Button>
                <Button size="sm" variant="ghost" icon={UserMinus} iconOnly onClick={() => setAction({ kind: 'remove', member })}>
                  {t('members.remove', { name: member.name })}
                </Button>
              </span>
            )}
          </li>
        ))}
      </ul>
      <ConfirmDialog
        open={Boolean(action)}
        title={action?.kind === 'remove' ? t('members.removeTitle', { name: action?.member.name }) : t('members.ownerTitle', { name: action?.member.name })}
        message={
          action?.kind === 'remove'
            ? t('members.removeText')
            : t('members.ownerText')
        }
        confirmLabel={action?.kind === 'remove' ? t('members.removeMember') : t('members.transfer')}
        tone={action?.kind === 'remove' ? 'danger' : 'primary'}
        pending={pending}
        onConfirm={confirm}
        onCancel={() => setAction(null)}
      />
    </section>
  );
}
