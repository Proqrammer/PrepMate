import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, BookCopy, Crown, LogIn, Plus, Radio, Ticket, Trophy, Users, Zap } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { Input } from '@/components/Input/Input';
import { Badge } from '@/components/Badge/Badge';
import { ErrorState } from '@/components/ErrorState/ErrorState';
import { PageHeader } from '@/components/PageHeader/PageHeader';
import { PageLoader } from '@/components/Spinner/Spinner';
import { GroupFormModal } from '@/sections/Groups/GroupFormModal';
import { useFetch } from '@/hooks/useAsync';
import { useToast } from '@/hooks/useToast';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { listGroups } from '@/services/groups.service';
import { extractInviteCode } from '@/utils/groups';
import shared from '@/sections/Groups/Groups.module.scss';
import { cx } from '@/utils/cx';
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

  const joinForm = (
    <form className={styles.joinForm} onSubmit={join}>
      <Input
        label={t('groups.haveInvite')}
        hideLabel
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
  );

  let content;
  if (initialLoading) content = <PageLoader label={t('groups.loading')} />;
  else if (error && !groups) content = <ErrorState title={t('groups.failed')} error={error} onRetry={reload} />;
  else if (!groups.length)
    content = (
      <>
        <section className={styles.start}>
          <div className={styles.way}>
            <span className={styles.wayIcon} aria-hidden="true">
              <Users />
            </span>
            <h2 className={styles.wayTitle}>{t('groups.emptyTitle')}</h2>
            <p className={styles.wayText}>{t('groups.emptyText')}</p>
            <Button icon={Plus} onClick={() => setCreating(true)}>
              {t('groups.createGroup')}
            </Button>
          </div>
          <div className={styles.way}>
            <span className={cx(styles.wayIcon, styles.ticket)} aria-hidden="true">
              <Ticket />
            </span>
            <h2 className={styles.wayTitle}>{t('groups.haveInvite')}</h2>
            {joinForm}
          </div>
        </section>
        <ul className={styles.about} role="list">
          {[
            { icon: BookCopy, title: t('group.tabs.sets'), text: t('group.setsIntro') },
            { icon: Zap, title: t('group.tabs.quizzes'), text: t('group.quizIntro') },
            { icon: Trophy, title: t('group.tabs.leaderboard'), text: t('groups.aboutLeaderboard') },
          ].map(({ icon: Icon, title, text }) => (
            <li key={title}>
              <Icon aria-hidden="true" />
              <h3>{title}</h3>
              <p>{text}</p>
            </li>
          ))}
        </ul>
      </>
    );
  else
    content = (
      <>
        <ul className={styles.grid}>
          {groups.map((group) => (
            <li key={group.id} className={styles.group}>
              <div className={styles.groupHead}>
                <span className={styles.groupIcon} aria-hidden="true">
                  <Users />
                </span>
                <h2 className={styles.groupName}>
                  <Link to={`/groups/${group.id}`}>{group.name}</Link>
                </h2>
                <ArrowRight className={styles.arrow} aria-hidden="true" />
              </div>
              {(group.role === 'owner' || group.openRoomCount > 0) && (
                <p className={styles.badges}>
                  {group.role === 'owner' && (
                    <Badge tone="accent" icon={Crown}>
                      {t('groups.owner')}
                    </Badge>
                  )}
                  {group.openRoomCount > 0 && (
                    <Badge tone="success" icon={Radio}>
                      {t('groups.liveQuizzes', { count: group.openRoomCount })}
                    </Badge>
                  )}
                </p>
              )}
              {group.description && <p className={styles.description}>{group.description}</p>}
              <p className={cx(shared.meta, styles.facts)}>
                <span>
                  <Users aria-hidden="true" /> {t('groups.members', { count: group.memberCount })}
                </span>
                <span>
                  <BookCopy aria-hidden="true" /> {t('groups.sharedSets', { count: group.setCount })}
                </span>
              </p>
            </li>
          ))}
        </ul>
        <section className={styles.join} aria-labelledby="join-title">
          <span className={cx(styles.wayIcon, styles.ticket)} aria-hidden="true">
            <Ticket />
          </span>
          <h2 id="join-title" className={styles.joinTitle}>
            {t('groups.haveInvite')}
          </h2>
          {joinForm}
        </section>
      </>
    );

  return (
    <div className={styles.page}>
      <PageHeader
        title={t('groups.title')}
        description={t('groups.intro')}
        actions={
          groups?.length > 0 && (
            <Button icon={Plus} onClick={() => setCreating(true)}>
              {t('groups.newGroup')}
            </Button>
          )
        }
      />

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
