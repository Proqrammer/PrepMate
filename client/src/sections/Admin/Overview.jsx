import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Activity, AlertTriangle, ChevronRight, CircleCheck, FileText, GraduationCap, Layers, RefreshCw, Sparkles, Users } from 'lucide-react';
import { CountUp } from '@/components/CountUp/CountUp';
import { ErrorState } from '@/components/ErrorState/ErrorState';
import { Glider } from '@/components/Glider/Glider';
import { PageLoader } from '@/components/Spinner/Spinner';
import { useFetch } from '@/hooks/useAsync';
import { getAdminOverview } from '@/services/admin.service';
import { formatWith, useT } from '@/i18n';
import { cx } from '@/utils/cx';
import { DailyBarChart } from './DailyBarChart';
import { MetricTile } from './MetricTile';
import { REFRESH_MS, sumOf } from './adminMetrics';
import styles from './Overview.module.scss';

const fetchOverview = (signal) => getAdminOverview({ signal });

/** Asks again some time after each answer; a tab in the background waits until somebody looks at it. Returns how it went so far. */
function useRefresh({ reload, loading, error }) {
  const [last, setLast] = useState({ loading, round: 0, failed: false });
  if (last.loading !== loading) setLast(loading ? { ...last, loading } : { loading, round: last.round + 1, failed: Boolean(error) });
  useEffect(() => {
    if (loading) return undefined;
    const onVisible = () => !document.hidden && reload();
    const timer = setTimeout(() => (document.hidden ? document.addEventListener('visibilitychange', onVisible, { once: true }) : reload()), REFRESH_MS);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [reload, loading]);
  return last;
}

/** Figures with their daily series; each keeps its colour in its tile and in the chart. */
function metricsOf(t, { users, materials, generations, mockExams, flashcardReviews }, points) {
  const inWeek = (count) => t('admin.stats.lastWeek', { count });
  const materialsNote = 'materials' in points[0] ? inWeek(sumOf(points.slice(-7), 'materials')) : ''; // an older server does not send them
  return [
    { id: 'signups', series: 'signups', colour: 1, icon: Users, label: t('admin.tabs.users'), chart: t('admin.signUps'), value: users.total, note: inWeek(users.newThisWeek), weekly: true },
    { id: 'active', series: 'activeUsers', colour: 2, icon: Activity, label: t('admin.live.activeWeek'), chart: t('admin.activeUsers'), value: users.activeLast7Days, note: t('admin.live.ofUsers', { count: users.total }) },
    {
      id: 'generations',
      series: 'generations',
      part: 'failedGenerations',
      colour: 3,
      icon: Sparkles,
      label: t('admin.stats.generationsToday'),
      chart: t('admin.generations'),
      value: generations.today.total,
      note: t('admin.stats.generationsNote', { failed: generations.today.failed, running: generations.inProgress }),
      alert: generations.today.failed > 0,
      busy: generations.inProgress > 0,
    },
    { id: 'materials', series: 'materials', colour: 6, icon: FileText, label: t('subject.tabs.materials'), chart: t('admin.live.newMaterials'), value: materials.total, note: materialsNote, weekly: true },
    { id: 'mockExams', series: 'mockExams', colour: 5, icon: GraduationCap, label: t('subject.tabs.mockExams'), chart: t('subject.tabs.mockExams'), value: mockExams.total, note: inWeek(mockExams.last7Days), weekly: true },
    { id: 'reviews', series: 'flashcardReviews', colour: 8, icon: Layers, label: t('admin.stats.reviews'), chart: t('admin.stats.reviews'), value: flashcardReviews.total, note: inWeek(flashcardReviews.last7Days), weekly: true },
  ];
}

function LiveStrip({ generatedAt, round, failed, loading, onRefresh }) {
  const t = useT();
  const time = formatWith({ hour: '2-digit', minute: '2-digit', second: '2-digit' }, new Date(generatedAt));
  return (
    <div className={cx(styles.live, failed && styles.liveFailed)}>
      <span className={styles.liveSign}>
        <span className={styles.liveDot} aria-hidden="true" />
        {failed ? t('admin.live.failed') : t('admin.live.on')}
      </span>
      <span className={styles.liveTime}>{t('admin.updated', { date: time })}</span>
      <button type="button" className={cx(styles.refresh, loading && styles.refreshing)} onClick={onRefresh} disabled={loading}>
        <RefreshCw aria-hidden="true" /> {t('admin.live.refresh')}
      </button>
      {/* Fills until the next refresh. */}
      <span key={round} className={styles.countdown} style={{ '--refresh': `${REFRESH_MS}ms` }} aria-hidden="true" />
    </div>
  );
}

function Rows({ rows, top }) {
  return (
    <dl className={styles.rows}>
      {rows.map(({ label, value, danger, to }) => (
        <div key={label} className={cx(styles.row, danger && value > 0 && styles.rowDanger)}>
          <dt>
            {danger && value > 0 && <AlertTriangle aria-hidden="true" />}
            {to && value > 0 ? (
              <Link to={to}>
                {label} <ChevronRight aria-hidden="true" />
              </Link>
            ) : (
              label
            )}
          </dt>
          <dd>
            <CountUp value={value} />
          </dd>
          <span className={styles.meter} aria-hidden="true">
            <span style={{ '--v': top ? value / top : 0 }} />
          </span>
        </div>
      ))}
    </dl>
  );
}

/** A whole and its good part as a ring, the parts below it. */
function RingCard({ id, colour, title, total, share, rows, children }) {
  return (
    <section className={styles.card} data-subject={colour} aria-labelledby={id}>
      <h2 id={id} className={styles.cardTitle}>
        {title}
      </h2>
      <div className={styles.ring}>
        <svg viewBox="0 0 120 120" aria-hidden="true">
          <circle cx="60" cy="60" r="51" className={styles.ringTrack} />
          <circle cx="60" cy="60" r="51" pathLength="100" className={styles.ringValue} style={{ '--share': total ? (share / total) * 100 : 0 }} />
        </svg>
        <p>
          <strong>
            <CountUp value={total} />
          </strong>
        </p>
      </div>
      <Rows top={total} rows={rows} />
      {children}
    </section>
  );
}

/** The first page of the admin panel: figures that refresh by themselves; a chosen figure opens its last 30 days. */
export function Overview() {
  const t = useT();
  const [chosenId, setChosenId] = useState('active');
  const { data, error, loading, initialLoading, reload } = useFetch(fetchOverview);
  const { round, failed } = useRefresh({ reload, loading, error });
  if (initialLoading) return <PageLoader label={t('admin.loadingStats')} />;
  if (!data) return <ErrorState title={t('admin.statsFailed')} error={error} onRetry={reload} />;

  const { overview, series } = data;
  const { users, subjects, materials, generations, groups } = overview;
  const metrics = metricsOf(t, overview, series.points);
  const chosen = metrics.find((metric) => metric.id === chosenId);
  const week = generations.last7Days;
  const content = [
    { label: t('header.subjects'), value: subjects.total },
    { label: t('subject.tabs.materials'), value: materials.total },
    { label: t('admin.live.scanned'), value: materials.ocr },
    { label: t('admin.failures.materials'), value: materials.failed, danger: true, to: '?tab=failures' },
    { label: t('groups.title'), value: groups.total },
    { label: t('admin.live.sharedSets'), value: groups.sharedSets },
    { label: t('admin.live.quizzes'), value: groups.quizRooms },
  ];

  return (
    <div className={styles.overview}>
      <LiveStrip generatedAt={overview.generatedAt} round={round} failed={failed} loading={loading} onRefresh={reload} />
      <div className={styles.tiles} role="group" aria-label={t('admin.live.choose')}>
        <Glider on="[aria-pressed='true']" watch={chosenId} className={styles.tilesGlider} />
        {metrics.map((metric) => (
          <MetricTile key={metric.id} metric={metric} points={series.points} chosen={metric.id === chosenId} onChoose={() => setChosenId(metric.id)} />
        ))}
      </div>
      <DailyBarChart
        title={chosen.chart}
        icon={chosen.icon}
        colour={chosen.colour}
        points={series.points}
        valueKey={chosen.series}
        valueLabel={chosen.chart}
        partKey={chosen.part}
        partLabel={chosen.part && t('admin.failed')}
      />
      <div className={styles.cards}>
        <RingCard
          id="overview-week"
          colour="3"
          title={t('admin.stats.generationsWeek')}
          total={week.total}
          share={week.total - week.failed}
          rows={[
            { label: t('admin.live.succeeded'), value: week.total - week.failed },
            { label: t('admin.failed'), value: week.failed, danger: true, to: '?tab=failures' },
            { label: t('admin.live.running'), value: generations.inProgress },
          ]}
        >
          {week.total > 0 && !week.failed && (
            <p className={styles.good}>
              <CircleCheck aria-hidden="true" /> {t('admin.failures.noGenerations')}
            </p>
          )}
        </RingCard>
        <RingCard
          id="overview-accounts"
          colour="1"
          title={t('admin.live.accounts')}
          total={users.total}
          share={users.activeLast7Days}
          rows={[
            { label: t('admin.live.activeWeek'), value: users.activeLast7Days },
            { label: t('admin.live.newWeek'), value: users.newThisWeek },
            { label: t('admin.live.admins'), value: users.admins },
            { label: t('admin.stats.disabled'), value: users.disabled, danger: true, to: '?tab=users' },
          ]}
        />
        <section className={styles.card} data-subject="6" aria-labelledby="overview-content">
          <h2 id="overview-content" className={styles.cardTitle}>
            {t('admin.live.content')}
          </h2>
          <Rows top={Math.max(...content.map((row) => row.value))} rows={content} />
        </section>
      </div>
    </div>
  );
}
