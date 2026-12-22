import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BookCopy, Crown, LogIn, Plus, Radio, Users } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { Input } from '@/components/Input/Input';
import { Badge } from '@/components/Badge/Badge';
import { EmptyState } from '@/components/EmptyState/EmptyState';
import { ErrorState } from '@/components/ErrorState/ErrorState';
import { PageLoader } from '@/components/Spinner/Spinner';
import { GroupFormModal } from '@/sections/Groups/GroupFormModal';
import { useFetch } from '@/hooks/useAsync';
import { useToast } from '@/hooks/useToast';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { listGroups } from '@/services/groups.service';
import { extractInviteCode } from '@/utils/groups';
import shared from '@/sections/Groups/Groups.module.scss';
import { useT } from '@/i18n';
import styles from './Groups.module.scss';

const fetchGroups = (signal) => listGroups({ signal });

export default function Groups() {
  const t = useT();
  useDocumentTitle(t('groups.title'));
  const navigate = useNavigate();
  const toast = useToast();
  const { data: groups, error, initialLoading, reload } = useFetch(fetchGroups);
  const [creating, setCreating] = useState(false);
  const [code, setCode] = useState('');

  const join = (event) => {
    event.preventDefault();
    const value = extractInviteCode(code);
    if (value) navigate(`/join/${value}`);
  };

  let content;
  if (initialLoading) content = <PageLoader label={t('groups.loading')} />;
  else if (error && !groups) content = <ErrorState title={t('groups.failed')} error={error} onRetry={reload} />;
  else if (!groups.length)
    content = (
      <EmptyState
        icon={Users}
        title={t('groups.emptyTitle')}
        description={t('groups.emptyText')}
        action={
          <Button icon={Plus} onClick={() => setCreating(true)}>
            {t('groups.createGroup')}
          </Button>
        }
      />
    );
  else
    content = (
      <ul className={styles.grid}>
        {groups.map((group) => (
          <li key={group.id} className={shared.card}>
            <div className={shared.spread}>
              <h2 className={shared.cardTitle}>
                <Link to={`/groups/${group.id}`}>{group.name}</Link>
              </h2>
              {group.role === 'owner' && (
                <Badge tone="accent" icon={Crown}>
                  {t('groups.owner')}
                </Badge>
              )}
            </div>
            {group.description && <p className={styles.description}>{group.description}</p>}
            <p className={shared.meta}>
              <span>
                <Users aria-hidden="true" /> {t('groups.members', { count: group.memberCount })}
              </span>
              <span>
                <BookCopy aria-hidden="true" /> {t('groups.sharedSets', { count: group.setCount })}
              </span>
              {group.openRoomCount > 0 && (
                <span className={styles.live}>
                  <Radio aria-hidden="true" /> {t('groups.liveQuizzes', { count: group.openRoomCount })}
                </span>
              )}
            </p>
          </li>
        ))}
      </ul>
    );

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div>
          <p className={styles.eyebrow}>{t('groups.eyebrow')}</p>
          <h1 className={styles.title}>{t('groups.title')}</h1>
          <p className={styles.subtitle}>{t('groups.intro')}</p>
        </div>
        {groups?.length > 0 && (
          <Button icon={Plus} onClick={() => setCreating(true)}>
            {t('groups.newGroup')}
          </Button>
        )}
      </header>

      <form className={styles.join} onSubmit={join}>
        <Input
          label={t('groups.haveInvite')}
          placeholder={t('groups.invitePlaceholder')}
          value={code}
          onChange={(e) => setCode(e.target.value)}
          maxLength={200}
          className={styles.joinInput}
        />
        <Button type="submit" variant="secondary" icon={LogIn} disabled={!extractInviteCode(code)}>
          {t('groups.join')}
        </Button>
      </form>

      {content}

      {creating && (
        <GroupFormModal
          open
          onClose={() => setCreating(false)}
          onSaved={(group) => {
            setCreating(false);
            toast.success(t('groups.created', { name: group.name }));
            navigate(`/groups/${group.id}`);
          }}
        />
      )}
    </div>
  );
}
