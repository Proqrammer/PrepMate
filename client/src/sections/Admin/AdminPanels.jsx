import { useCallback, useState } from 'react';
import { AlertTriangle, BookOpen, CalendarDays, ChevronLeft, ChevronRight, CircleCheck, Database, FileX2, GraduationCap, Layers, ScrollText, Server, Sparkles, UserX, Users, UsersRound } from 'lucide-react';
import { Badge } from '@/components/Badge/Badge';
import { Button } from '@/components/Button/Button';
import { CountUp } from '@/components/CountUp/CountUp';
import { ErrorState } from '@/components/ErrorState/ErrorState';
import { Spinner } from '@/components/Spinner/Spinner';
import { useFetch } from '@/hooks/useAsync';
import { getAdminFailures, getAuditLog, getSystemInfo } from '@/services/admin.service';
import { formatDateTime } from '@/utils/formatDate';
import { t, useT } from '@/i18n';
import { cx } from '@/utils/cx';
import { serverText } from '@/i18n/serverText';
import styles from './Admin.module.scss';

/** Overview cards. */
export function StatCards({ overview }) {
  const t = useT();
  const o = overview;
  const cards = [
    { icon: Users, tone: 'primary', label: t('admin.tabs.users'), value: o.users.total, note: t('admin.stats.usersNote', { new: o.users.newThisWeek, active: o.users.activeLast7Days }) },
    { icon: BookOpen, tone: 'accent', label: t('header.subjects'), value: o.subjects.total, note: t('admin.stats.materialsNote', { count: o.materials.total, ocr: o.materials.ocr, failed: o.materials.failed }) },
    {
      icon: Sparkles,
      tone: 'teal',
      label: t('admin.stats.generationsToday'),
      value: o.generations.today.total,
      note: t('admin.stats.generationsNote', { failed: o.generations.today.failed, running: o.generations.inProgress }),
      alert: o.generations.today.failed > 0,
    },
    {
      icon: CalendarDays,
      tone: 'success',
      label: t('admin.stats.generationsWeek'),
      value: o.generations.last7Days.total,
      note: t('admin.stats.failedNote', { count: o.generations.last7Days.failed }),
      alert: o.generations.last7Days.failed > 0,
    },
    { icon: GraduationCap, tone: 'accent', label: t('subject.tabs.mockExams'), value: o.mockExams.total, note: t('admin.stats.lastWeek', { count: o.mockExams.last7Days }) },
    { icon: Layers, tone: 'primary', label: t('admin.stats.reviews'), value: o.flashcardReviews.total, note: t('admin.stats.lastWeek', { count: o.flashcardReviews.last7Days }) },
    { icon: UsersRound, tone: 'success', label: t('groups.title'), value: o.groups.total, note: `${t('groups.sharedSets', { count: o.groups.sharedSets })} · ${t('admin.stats.quizzes', { count: o.groups.quizRooms })}` },
    { icon: UserX, tone: 'danger', label: t('admin.stats.disabled'), value: o.users.disabled, note: t('admin.stats.admins', { count: o.users.admins }) },
  ];
  return (
    <ul className={styles.cards}>
      {cards.map(({ icon: Icon, ...card }) => (
        <li key={card.label} className={cx(styles.statCard, styles[`tone-${card.tone}`])}>
          <span className={styles.statIcon} aria-hidden="true">
            <Icon />
          </span>
          <span className={styles.statValue}>
            <CountUp value={card.value} />
          </span>
          <span className={styles.statLabel}>{card.label}</span>
          <span className={card.alert ? styles.statNoteAlert : styles.statNote}>{card.note}</span>
        </li>
      ))}
    </ul>
  );
}

function SectionHead({ id, icon: Icon, tone = 'primary', title, text }) {
  return (
    <div className={styles.sectionHead}>
      <span className={cx(styles.sectionIcon, styles[`tone-${tone}`])} aria-hidden="true">
        <Icon />
      </span>
      <div className={styles.sectionText}>
        <h2 id={id} className={styles.sectionTitle}>
          {title}
        </h2>
        {text && <p className={styles.muted}>{text}</p>}
      </div>
    </div>
  );
}

/** Nothing went wrong: said with a green tick, not with an empty box. */
function AllGood({ children }) {
  return (
    <p className={styles.allGood}>
      <CircleCheck aria-hidden="true" /> {children}
    </p>
  );
}

const fetchFailures = (signal) => getAdminFailures({ signal });

/** Recent failed jobs and failed materials (incl. OCR): error messages only, never text or file names. */
export function FailuresPanel() {
  const t = useT();
  const { data, error, initialLoading, reload } = useFetch(fetchFailures);
  if (initialLoading) return <Spinner showLabel label={t('admin.failures.loading')} />;
  if (error && !data) return <ErrorState title={t('admin.failures.failed')} error={error} onRetry={reload} />;
  return (
    <div className={styles.twoCol}>
      <section className={styles.section} aria-labelledby="failed-jobs">
        <SectionHead id="failed-jobs" icon={AlertTriangle} tone="danger" title={t('admin.failures.generations')} />
        {!data.jobs.length ? (
          <AllGood>{t('admin.failures.noGenerations')}</AllGood>
        ) : (
          <ul className={styles.failList}>
            {data.jobs.map((job) => (
              <li key={job.id} className={styles.failItem}>
                <p className={styles.failError}>{serverText(job.error) || t('common.unknownError')}</p>
                <p className={styles.muted}>
                  {t('admin.failures.jobMeta', { date: formatDateTime(job.createdAt), email: job.ownerEmail, parts: job.parts.map((part) => t(`admin.parts.${part}`)).join(', ') })}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className={styles.section} aria-labelledby="failed-materials">
        <SectionHead id="failed-materials" icon={FileX2} tone="danger" title={t('admin.failures.materials')} text={t('admin.failures.privateNote')} />
        {!data.materials.length ? (
          <AllGood>{t('admin.failures.noMaterials')}</AllGood>
        ) : (
          <ul className={styles.failList}>
            {data.materials.map((m) => (
              <li key={m.id} className={styles.failItem}>
                <p className={styles.failError}>{serverText(m.error) || t('common.unknownError')}</p>
                <p className={styles.muted}>
                  {formatDateTime(m.createdAt)} · {m.ownerEmail} · {m.kind.toUpperCase()}
                  {m.pageCount ? `, ${t('units.pages', { count: m.pageCount })}` : ''} {m.ocr && <Badge tone="primary">{t('admin.ocr')}</Badge>}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

const fetchSystem = (signal) => getSystemInfo({ signal });
const uptime = (sec) => {
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return [d && `${d} d`, h && `${h} h`, t('common.minutes', { count: m })].filter(Boolean).join(' ');
};

export function SystemPanel() {
  const t = useT();
  const { data, error, initialLoading, reload } = useFetch(fetchSystem);
  if (initialLoading) return <Spinner showLabel label={t('admin.system.loading')} />;
  if (error && !data) return <ErrorState title={t('admin.system.failed')} error={error} onRetry={reload} />;
  const rows = [
    [t('admin.system.version'), data.version],
    [t('admin.system.node'), data.node],
    [t('admin.system.environment'), data.environment],
    [t('admin.system.aiProvider'), data.aiProvider === 'local' ? t('admin.system.localEngine') : data.aiProvider],
    [t('admin.system.ocr'), data.ocrEnabled ? t('admin.system.enabled') : t('admin.system.disabled'), data.ocrEnabled ? 'success' : 'neutral'],
    // R3-C: optional local AI (Ollama)
    ...(data.localAi
      ? [
          [t('admin.system.localAiMode'), { local: t('admin.system.modeOff'), hybrid: t('admin.system.modeHybrid'), ollama: t('admin.system.modeFull') }[data.localAi.mode] ?? data.localAi.mode],
          [
            t('admin.system.ollama'),
            `${{ ready: t('admin.system.ready'), not_reachable: t('admin.system.notRunning'), model_missing: t('admin.system.modelMissing', { models: data.localAi.missing?.join(', ') }) }[data.localAi.state] ?? data.localAi.state} — ${data.localAi.url}${data.localAi.version ? `, v${data.localAi.version}` : ''}`,
            data.localAi.state === 'ready' ? 'success' : 'warning',
          ],
          [t('admin.system.models'), data.localAi.models?.length ? data.localAi.models.map((m) => m.name).join(', ') : '—'],
          [t('admin.system.queue'), t('admin.system.queueText', { running: data.localAi.queue?.active ?? 0, waiting: data.localAi.queue?.waiting ?? 0 })],
        ]
      : []),
    [t('admin.system.uptime'), uptime(data.uptimeSec)],
    [t('admin.system.memory'), t('units.mb', { count: data.memoryMb })],
    [t('admin.system.adminEmails'), data.adminEmailCount],
    [t('admin.system.database'), data.database.state, data.database.state === 'connected' ? 'success' : 'warning'],
  ];
  const counts = Object.entries(data.database.counts);
  const most = Math.max(1, ...counts.map(([, count]) => count));
  return (
    <div className={styles.twoCol}>
      <section className={styles.section} aria-labelledby="system-title">
        <SectionHead id="system-title" icon={Server} title={t('admin.system.server')} />
        <dl className={styles.dl}>
          {rows.map(([k, v, state]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>
                {state && <span className={cx(styles.dot, styles[`dot-${state}`])} aria-hidden="true" />}
                {v}
              </dd>
            </div>
          ))}
        </dl>
      </section>
      <section className={styles.section} aria-labelledby="db-title">
        <SectionHead id="db-title" icon={Database} tone="teal" title={t('admin.system.documents')} />
        <dl className={cx(styles.dl, styles.bars)}>
          {counts.map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>
                <CountUp value={v} />
              </dd>
              <dd className={styles.barTrack} aria-hidden="true">
                <span style={{ width: `${(v / most) * 100}%` }} />
              </dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}

const ACTIONS = { 'user.disable': 'admin.auditActions.disabled', 'user.enable': 'admin.auditActions.enabled' };

export function AuditLogPanel() {
  const t = useT();
  const [page, setPage] = useState(1);
  const fetcher = useCallback((signal) => getAuditLog({ page, limit: 20 }, { signal }), [page]);
  const { data, error, initialLoading, reload } = useFetch(fetcher);
  if (initialLoading) return <Spinner showLabel label={t('admin.audit.loading')} />;
  if (error && !data) return <ErrorState title={t('admin.audit.failed')} error={error} onRetry={reload} />;
  return (
    <section className={styles.section} aria-labelledby="audit-title">
      <SectionHead id="audit-title" icon={ScrollText} title={t('admin.tabs.audit')} />
      {!data.entries.length ? (
        <p className={cx(styles.muted, styles.pad)}>{t('admin.audit.empty')}</p>
      ) : (
        <div className={styles.tableWrap}>
          <table className={cx(styles.table, styles.stacked)}>
            <thead>
              <tr>
                <th scope="col">{t('admin.audit.when')}</th>
                <th scope="col">{t('header.admin')}</th>
                <th scope="col">{t('admin.audit.action')}</th>
                <th scope="col">{t('common.accountPage')}</th>
              </tr>
            </thead>
            <tbody>
              {data.entries.map((e) => (
                <tr key={e.id}>
                  <td data-label={t('admin.audit.when')}>{formatDateTime(e.createdAt)}</td>
                  <td data-label={t('header.admin')}>{e.actorEmail}</td>
                  <td data-label={t('admin.audit.action')}>
                    <Badge tone={e.action === 'user.disable' ? 'danger' : 'success'}>
                      {ACTIONS[e.action] ? t(ACTIONS[e.action]) : e.action}
                    </Badge>
                  </td>
                  <td data-label={t('common.accountPage')}>{e.target.email}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data.pages > 1 && (
        <div className={styles.pager}>
          <span className={styles.muted}>
            {t('common.pageOf', { page: data.page, pages: data.pages })}
          </span>
          <Button size="sm" variant="secondary" icon={ChevronLeft} disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
            {t('common.previous')}
          </Button>
          <Button size="sm" variant="secondary" iconRight={ChevronRight} disabled={page >= data.pages} onClick={() => setPage((p) => p + 1)}>
            {t('common.next')}
          </Button>
        </div>
      )}
    </section>
  );
}
