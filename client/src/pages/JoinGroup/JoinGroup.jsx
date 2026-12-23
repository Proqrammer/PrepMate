import { useCallback, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ShieldCheck, Users } from 'lucide-react';
import { SlideScene } from '@/components/SlideScene/SlideScene';
import { Button } from '@/components/Button/Button';
import { Callout } from '@/components/Callout/Callout';
import { EmptyState } from '@/components/EmptyState/EmptyState';
import { PageLoader } from '@/components/Spinner/Spinner';
import { useFetch } from '@/hooks/useAsync';
import { useToast } from '@/hooks/useToast';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { joinGroup, previewInvite } from '@/services/groups.service';
import { getErrorCode, getErrorMessage } from '@/utils/errors';
import { useT } from '@/i18n';
import styles from './JoinGroup.module.scss';

export default function JoinGroup() {
  const t = useT();
  useDocumentTitle(t('joinGroup.title'));
  const { code } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const fetcher = useCallback((signal) => previewInvite(code, { signal }), [code]);
  const { data, error, initialLoading } = useFetch(fetcher);
  const [pending, setPending] = useState(false);
  const [joinError, setJoinError] = useState(null);

  const join = async () => {
    setPending(true);
    setJoinError(null);
    try {
      const group = await joinGroup(code);
      toast.success(t('joinGroup.joined', { name: group.name }));
      navigate(`/groups/${group.id}`, { replace: true });
    } catch (err) {
      setJoinError(err);
      setPending(false);
    }
  };

  if (initialLoading) return <PageLoader label={t('joinGroup.checking')} />;
  if (error) {
    const limited = getErrorCode(error) === 'RATE_LIMITED';
    return (
      <EmptyState
        icon={Users}
        title={limited ? t('joinGroup.tooManyTitle') : t('joinGroup.invalidTitle')}
        description={limited ? getErrorMessage(error) : t('joinGroup.invalidText')}
        action={<Button to="/groups">{t('joinGroup.goToGroups')}</Button>}
      />
    );
  }

  const { group, alreadyMember } = data;
  return (
    <section className={styles.card} aria-labelledby="join-title">
      <header className={styles.head}>
        <SlideScene />
        <div className={styles.clear}>
          <span className={styles.icon} aria-hidden="true">
            <Users />
          </span>
          <p className={styles.kind}>{t('joinGroup.title')}</p>
          <h1 id="join-title" className={styles.title}>
            {group.name}
          </h1>
          <p className={styles.meta}>{t('joinGroup.meta', { count: group.memberCount, limit: group.memberLimit, name: group.ownerName })}</p>
        </div>
      </header>
      <div className={styles.body}>
        {group.description && <p className={styles.description}>{group.description}</p>}
        <Callout tone="info" icon={ShieldCheck} title={t('joinGroup.visibleTitle')}>
          {t('joinGroup.visibleText')}
        </Callout>
        {joinError && (
          <Callout tone="danger" role="alert">
            {getErrorMessage(joinError)}
          </Callout>
        )}
        <div className={styles.actions}>
          {alreadyMember ? (
            <Button size="lg" to={`/groups/${group.id}`}>
              {t('joinGroup.alreadyMember')}
            </Button>
          ) : (
            <Button size="lg" onClick={join} loading={pending} disabled={group.full}>
              {group.full ? t('joinGroup.full') : t('joinGroup.join')}
            </Button>
          )}
          <Button size="lg" variant="ghost" to="/groups">
            {t('joinGroup.notNow')}
          </Button>
        </div>
      </div>
    </section>
  );
}
