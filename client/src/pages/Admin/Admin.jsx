import { useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AlertTriangle, LayoutDashboard, Mail, ScrollText, Server, Users } from 'lucide-react';
import { PageHeader } from '@/components/PageHeader/PageHeader';
import { Tabs, TabPanel } from '@/components/Tabs/Tabs';
import { AuditLogPanel, FailuresPanel, SystemPanel } from '@/sections/Admin/AdminPanels';
import { Overview } from '@/sections/Admin/Overview';
import { UsersTable } from '@/sections/Admin/UsersTable';
import { OutboxPanel } from '@/sections/MailOutbox/OutboxPanel'; // R3-B
import { useAuth } from '@/hooks/useAuth';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import NotFound from '@/pages/NotFound/NotFound';
import { useT } from '@/i18n';
import styles from '@/sections/Admin/Admin.module.scss';

const TAB_IDS = ['overview', 'users', 'failures', 'system', 'audit', 'outbox'];
/** Admin panel (W3 #14). Hidden for non-admins; the server answers 403 to them anyway. */
export default function Admin() {
  const t = useT();
  useDocumentTitle(t('header.admin'));
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = TAB_IDS.includes(searchParams.get('tab')) ? searchParams.get('tab') : 'overview';
  const selectTab = useCallback((id) => setSearchParams(id === 'overview' ? {} : { tab: id }, { replace: true }), [setSearchParams]);

  if (user?.role !== 'admin') return <NotFound />;

  const tabs = [
    { id: 'overview', label: t('admin.tabs.overview'), icon: LayoutDashboard },
    { id: 'users', label: t('admin.tabs.users'), icon: Users },
    { id: 'failures', label: t('admin.tabs.failures'), icon: AlertTriangle },
    { id: 'system', label: t('admin.tabs.system'), icon: Server },
    { id: 'audit', label: t('admin.tabs.audit'), icon: ScrollText },
    { id: 'outbox', label: t('admin.tabs.outbox'), icon: Mail }, // R3-B: dev email outbox
  ];
  const panels = {
    overview: <Overview />,
    users: <UsersTable currentUserId={user.id} />,
    failures: <FailuresPanel />,
    system: <SystemPanel />,
    audit: <AuditLogPanel />,
    outbox: <OutboxPanel />,
  };
  return (
    <div className={styles.page}>
      <PageHeader title={t('header.adminPanel')} description={t('admin.intro')} />
      <div>
        <Tabs variant="pills" tabs={tabs} activeId={tab} onChange={selectTab} idPrefix="admin" label={t('admin.sections')} className={styles.tabs} />
        <TabPanel idPrefix="admin" id={tab}>
          {panels[tab]}
        </TabPanel>
      </div>
    </div>
  );
}
