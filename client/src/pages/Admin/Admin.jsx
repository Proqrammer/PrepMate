import { useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Activity, AlertTriangle, LayoutDashboard, Mail, ScrollText, Server, Users } from 'lucide-react';
import { ErrorState } from '@/components/ErrorState/ErrorState';
import { PageLoader } from '@/components/Spinner/Spinner';
import { Tabs, TabPanel } from '@/components/Tabs/Tabs';
import { DailyBarChart } from '@/sections/Admin/DailyBarChart';
import { AuditLogPanel, FailuresPanel, StatCards, SystemPanel } from '@/sections/Admin/AdminPanels';
import { UsersTable } from '@/sections/Admin/UsersTable';
import { OutboxPanel } from '@/sections/MailOutbox/OutboxPanel'; // R3-B
import { useFetch } from '@/hooks/useAsync';
import { useAuth } from '@/hooks/useAuth';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { getAdminOverview } from '@/services/admin.service';
import { formatDateTime } from '@/utils/formatDate';
import NotFound from '@/pages/NotFound/NotFound';
import { useT } from '@/i18n';
import styles from '@/sections/Admin/Admin.module.scss';

const TAB_IDS = ['overview', 'users', 'failures', 'system', 'audit', 'outbox'];
const fetchOverview = (signal) => getAdminOverview({ signal });

function Overview() {
  const t = useT();
  const { data, error, initialLoading, reload } = useFetch(fetchOverview);
  if (initialLoading) return <PageLoader label={t('admin.loadingStats')} />;
  if (error && !data) return <ErrorState title={t('admin.statsFailed')} error={error} onRetry={reload} />;
  const { overview, series } = data;
  return (
    <div className={styles.stack}>
      <StatCards overview={overview} />
      <div className={styles.charts}>
        <DailyBarChart title={t('admin.signUps')} points={series.points} valueKey="signups" valueLabel={t('admin.signUps')} />
        <DailyBarChart title={t('admin.activeUsers')} points={series.points} valueKey="activeUsers" valueLabel={t('admin.activeUsers')} />
        <DailyBarChart
          title={t('admin.generations')}
          points={series.points}
          valueKey="generations"
          valueLabel={t('admin.generations')}
          partKey="failedGenerations"
          partLabel={t('admin.failed')}
        />
      </div>
      <p className={styles.mutedCenter}>{t('admin.updated', { date: formatDateTime(overview.generatedAt) })}</p>
    </div>
  );
}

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
      <header className={styles.pageHead}>
        <p className={styles.eyebrow}>
          <Activity aria-hidden="true" className={styles.inlineIcon} /> {t('admin.eyebrow')}
        </p>
        <h1 className={styles.title}>{t('header.adminPanel')}</h1>
        <p className={styles.muted}>{t('admin.intro')}</p>
      </header>
      <Tabs variant="pills" tabs={tabs} activeId={tab} onChange={selectTab} idPrefix="admin" label={t('admin.sections')} />
      <TabPanel idPrefix="admin" id={tab}>
        {panels[tab]}
      </TabPanel>
    </div>
  );
}
