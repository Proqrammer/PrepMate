import { useCallback, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { BookCopy, LogOut, Pencil, Plus, RefreshCw, Trash2, Trophy, Users, Zap } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { ConfirmDialog } from '@/components/ConfirmDialog/ConfirmDialog';
import { EmptyState } from '@/components/EmptyState/EmptyState';
import { ErrorState } from '@/components/ErrorState/ErrorState';
import { PageHeader } from '@/components/PageHeader/PageHeader';
import { PageLoader, Spinner } from '@/components/Spinner/Spinner';
import { Tabs, TabPanel } from '@/components/Tabs/Tabs';
import { GroupFormModal } from '@/sections/Groups/GroupFormModal';
import { InviteCard } from '@/sections/Groups/InviteCard';
import { Leaderboard } from '@/sections/Groups/Leaderboard';
import { MemberList } from '@/sections/Groups/MemberList';
import { RoomList } from '@/sections/Groups/RoomList';
import { PanelHead } from '@/sections/Groups/PanelHead';
import { SetList } from '@/sections/Groups/SetList';
import { ShareSetModal } from '@/sections/Groups/ShareSetModal';
import { StartRoomModal } from '@/sections/Groups/StartRoomModal';
import { useFetch } from '@/hooks/useAsync';
import { useToast } from '@/hooks/useToast';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { deleteGroup, getGroup, leaveGroup, listRooms, listSets } from '@/services/groups.service';
import { getErrorMessage, getErrorStatus } from '@/utils/errors';
import shared from '@/sections/Groups/Groups.module.scss';
import { useT } from '@/i18n';
import styles from './Group.module.scss';

const TAB_IDS = ['sets', 'quizzes', 'members', 'leaderboard'];
const ID_PREFIX = 'group';

export default function Group() {
  const t = useT();
  const { groupId } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = TAB_IDS.includes(searchParams.get('tab')) ? searchParams.get('tab') : 'sets';

  const fetchGroup = useCallback((signal) => getGroup(groupId, { signal }), [groupId]);
  const fetchSets = useCallback((signal) => listSets(groupId, { signal }), [groupId]);
  const fetchRooms = useCallback((signal) => listRooms(groupId, { signal }), [groupId]);
  const { data: group, error, initialLoading, reload, setData: setGroup } = useFetch(fetchGroup);
  const { data: sets, reload: reloadSets, error: setsError } = useFetch(fetchSets, { enabled: Boolean(group) });
  const { data: rooms, reload: reloadRooms, error: roomsError } = useFetch(fetchRooms, { enabled: Boolean(group) && tab === 'quizzes' });
  useDocumentTitle(group?.name ?? t('group.docTitle'));

  const [modal, setModal] = useState(null); // 'edit' | 'share' | 'room' | 'delete' | 'leave'
  const [pending, setPending] = useState(false);

  if (initialLoading) return <PageLoader label={t('group.loading')} />;
  if (error && !group) {
    if (getErrorStatus(error) === 404) {
      return (
        <EmptyState
          icon={Users}
          title={t('group.notFoundTitle')}
          description={t('group.notFoundText')}
          action={<Button to="/groups">{t('group.yourGroups')}</Button>}
        />
      );
    }
    return <ErrorState title={t('group.failed')} error={error} onRetry={reload} />;
  }

  const selectTab = (id) => setSearchParams(id === 'sets' ? {} : { tab: id }, { replace: true });
  const isOwner = group.me.isOwner;
  const tabs = [
    { id: 'sets', label: t('group.tabs.sets'), icon: BookCopy, count: group.setCount },
    { id: 'quizzes', label: t('group.tabs.quizzes'), icon: Zap, count: group.openRoomCount || undefined },
    { id: 'members', label: t('group.tabs.members'), icon: Users, count: group.memberCount },
    { id: 'leaderboard', label: t('group.tabs.leaderboard'), icon: Trophy },
  ];

  const runDanger = async () => {
    setPending(true);
    try {
      if (modal === 'delete') {
        await deleteGroup(group.id);
        toast.success(t('group.deleted', { name: group.name }));
      } else {
        const { deleted } = await leaveGroup(group.id);
        toast.success(deleted ? t('group.leftAndDeleted', { name: group.name }) : t('group.left', { name: group.name }));
      }
      navigate('/groups', { replace: true });
    } catch (err) {
      toast.error(getErrorMessage(err));
      setPending(false);
      setModal(null);
    }
  };

  let panel;
  if (tab === 'sets') {
    panel = (
      <div className={shared.stack}>
        {isOwner && group.memberCount === 1 && <InviteCard group={group} onChange={setGroup} />}
        <section className={shared.panel} aria-labelledby="sets-title">
          <PanelHead id="sets-title" title={t('group.tabs.sets')} text={t('group.setsIntro')}>
            {sets?.length > 0 && (
              <Button icon={Plus} onClick={() => setModal('share')}>
                {t('group.shareQuestions')}
              </Button>
            )}
          </PanelHead>
          {!sets && !setsError && (
            <div className={shared.pad}>
              <Spinner showLabel label={t('group.loadingSets')} />
            </div>
          )}
          {setsError && !sets && (
            <div className={shared.pad}>
              <ErrorState title={t('group.setsFailed')} error={setsError} onRetry={reloadSets} />
            </div>
          )}
          {sets && <SetList groupId={group.id} sets={sets} onShare={() => setModal('share')} />}
        </section>
      </div>
    );
  } else if (tab === 'quizzes') {
    panel = (
      <section className={shared.panel} aria-labelledby="quizzes-title">
        <PanelHead id="quizzes-title" title={t('group.tabs.quizzes')} text={t('group.quizIntro')}>
          {rooms && (
            <Button variant="secondary" icon={RefreshCw} onClick={reloadRooms}>
              {t('group.refresh')}
            </Button>
          )}
          {rooms?.open.length > 0 && (
            <Button icon={Zap} onClick={() => setModal('room')} disabled={!sets}>
              {t('group.startQuiz')}
            </Button>
          )}
        </PanelHead>
        {rooms ? (
          <RoomList rooms={rooms} canStart={Boolean(sets)} onStart={() => setModal('room')} />
        ) : (
          <div className={shared.pad}>
            {roomsError ? (
              <ErrorState title={t('group.quizzesFailed')} error={roomsError} onRetry={reloadRooms} />
            ) : (
              <Spinner showLabel label={t('group.loadingQuizzes')} />
            )}
          </div>
        )}
      </section>
    );
  } else if (tab === 'members') {
    panel = (
      <div className={styles.membersLayout}>
        <MemberList group={group} onChange={setGroup} />
        {isOwner && <InviteCard group={group} onChange={setGroup} />}
      </div>
    );
  } else {
    panel = <Leaderboard group={group} onChange={setGroup} />;
  }

  return (
    <div className={styles.page}>
      <PageHeader
        back={{ to: '/groups', label: t('group.allGroups') }}
        title={group.name}
        description={group.description}
        meta={isOwner ? t('group.metaOwner') : t('group.metaOwnedBy', { name: group.owner.name })}
        actions={
          isOwner ? (
            <>
              <Button variant="secondary" icon={Pencil} onClick={() => setModal('edit')}>
                {t('common.edit')}
              </Button>
              <Button variant="ghost" icon={Trash2} onClick={() => setModal('delete')}>
                {t('common.delete')}
              </Button>
            </>
          ) : (
            <Button variant="ghost" icon={LogOut} onClick={() => setModal('leave')}>
              {t('group.leave')}
            </Button>
          )
        }
      />

      <div>
        <Tabs tabs={tabs} activeId={tab} onChange={selectTab} idPrefix={ID_PREFIX} label={t('group.sections')} />
        <TabPanel idPrefix={ID_PREFIX} id={tab}>
          {panel}
        </TabPanel>
      </div>

      {modal === 'edit' && (
        <GroupFormModal
          open
          group={group}
          onClose={() => setModal(null)}
          onSaved={(next) => {
            setGroup(next);
            setModal(null);
            toast.success(t('group.updated'));
          }}
        />
      )}
      {modal === 'share' && (
        <ShareSetModal
          open
          groupId={group.id}
          onClose={() => setModal(null)}
          onShared={(set) => {
            setModal(null);
            toast.success(t('group.setShared', { title: set.title, group: group.name }));
            reloadSets();
            setGroup((g) => ({ ...g, setCount: g.setCount + 1 }));
          }}
        />
      )}
      {modal === 'room' && sets && <StartRoomModal open groupId={group.id} sets={sets} onClose={() => setModal(null)} />}
      <ConfirmDialog
        open={modal === 'delete' || modal === 'leave'}
        title={modal === 'delete' ? t('group.deleteTitle', { name: group.name }) : t('group.leaveTitle', { name: group.name })}
        message={
          modal === 'delete'
            ? t('group.deleteText')
            : isOwner
              ? t('group.leaveOnlyMember')
              : t('group.leaveText')
        }
        confirmLabel={modal === 'delete' ? t('group.delete') : t('group.leave')}
        pending={pending}
        onConfirm={runDanger}
        onCancel={() => setModal(null)}
      />
    </div>
  );
}
