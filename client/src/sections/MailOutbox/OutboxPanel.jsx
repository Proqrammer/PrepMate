import { useCallback, useState } from 'react';
import { ChevronLeft, ChevronRight, Copy, ExternalLink, Mail, Trash2 } from 'lucide-react';
import { Badge } from '@/components/Badge/Badge';
import { Button } from '@/components/Button/Button';
import { Callout } from '@/components/Callout/Callout';
import { ConfirmDialog } from '@/components/ConfirmDialog/ConfirmDialog';
import { ErrorState } from '@/components/ErrorState/ErrorState';
import { Spinner } from '@/components/Spinner/Spinner';
import { useFetch } from '@/hooks/useAsync';
import { useToast } from '@/hooks/useToast';
import { clearOutbox, getOutbox } from '@/services/mailOutbox.service';
import { getErrorMessage } from '@/utils/errors';
import { formatDateTime } from '@/utils/formatDate';
import { cx } from '@/utils/cx';
import adminStyles from '@/sections/Admin/Admin.module.scss';
import { t, Trans, useT } from '@/i18n';
import styles from './OutboxPanel.module.scss';

const isSafeHttpUrl = (url) => typeof url === 'string' && /^https?:\/\//i.test(url);

const KINDS = {
  verify_email: { get label() { return t('outbox.kinds.verify'); }, tone: 'primary' },
  password_reset: { get label() { return t('outbox.kinds.reset'); }, tone: 'accent' },
  password_changed: { get label() { return t('outbox.kinds.changed'); }, tone: 'neutral' },
  email_change_notice: { get label() { return t('outbox.kinds.changeNotice'); }, tone: 'warning' },
};

/** R3-B: Admin → Outbox. Emails stored instead of sent while SMTP is not configured (kept 7 days). */
export function OutboxPanel() {
  const t = useT();
  const toast = useToast();
  const [page, setPage] = useState(1);
  const [confirmClear, setConfirmClear] = useState(false);
  const [clearing, setClearing] = useState(false);
  const fetcher = useCallback((signal) => getOutbox({ page, limit: 20 }, { signal }), [page]);
  const { data, error, initialLoading, reload } = useFetch(fetcher);

  if (initialLoading) return <Spinner showLabel label={t('outbox.loading')} />;
  if (error && !data) return <ErrorState title={t('outbox.failed')} error={error} onRetry={reload} />;

  const copy = async (link) => {
    try {
      await navigator.clipboard.writeText(link);
      toast.success(t('outbox.linkCopied'));
    } catch {
      toast.error(t('outbox.copyFailed'));
    }
  };

  const clear = async () => {
    setClearing(true);
    try {
      await clearOutbox();
      setConfirmClear(false);
      setPage(1);
      reload();
      toast.success(t('outbox.emptied'));
    } catch (clearError) {
      toast.error(getErrorMessage(clearError));
    } finally {
      setClearing(false);
    }
  };

  return (
    <section className={adminStyles.section} aria-labelledby="outbox-title">
      <div className={adminStyles.sectionHead}>
        <span className={cx(adminStyles.sectionIcon, adminStyles['tone-primary'])} aria-hidden="true">
          <Mail />
        </span>
        <h2 id="outbox-title" className={cx(adminStyles.sectionTitle, adminStyles.sectionText)}>
          {t('outbox.title')}
        </h2>
        {data.total > 0 && (
          <Button variant="secondary" size="sm" icon={Trash2} onClick={() => setConfirmClear(true)}>
            {t('outbox.empty')}
          </Button>
        )}
      </div>
      <div className={styles.state}>
        {data.delivery === 'outbox' ? (
          <Callout tone="info" title={t('outbox.notSentTitle')}>
            {t('outbox.notSentText', { count: data.retentionDays })}
          </Callout>
        ) : (
          <Callout tone="success">{t('outbox.smtpReady')}</Callout>
        )}
      </div>

      {!data.entries.length ? (
        <p className={cx(adminStyles.muted, adminStyles.pad)}>{t('outbox.none')}</p>
      ) : (
        <ul className={styles.list}>
          {data.entries.map((entry) => {
            const kind = KINDS[entry.kind] ?? { label: entry.kind, tone: 'neutral' };
            return (
              <li key={entry.id} className={styles.item}>
                <div className={styles.meta}>
                  <Badge tone={kind.tone}>
                    {kind.label}
                  </Badge>
                  <span className={adminStyles.muted}>{formatDateTime(entry.createdAt)}</span>
                </div>
                <p className={styles.subject}>{entry.subject}</p>
                <p className={styles.to}>
                  <Trans k="outbox.to" values={{ email: entry.to }} components={{ address: <span className={styles.address} /> }} />
                </p>
                {isSafeHttpUrl(entry.link) && (
                  <div className={styles.linkRow}>
                    <code className={styles.link}>{entry.link}</code>
                    <span className={styles.linkActions}>
                      <Button variant="secondary" size="sm" icon={Copy} onClick={() => copy(entry.link)}>
                        {t('invite.copyLink')}
                      </Button>
                      <Button variant="ghost" size="sm" icon={ExternalLink} href={entry.link} target="_blank" rel="noopener noreferrer">
                        {t('common.open')}
                      </Button>
                    </span>
                  </div>
                )}
                <details className={styles.details}>
                  <summary>{t('outbox.showText')}</summary>
                  <pre className={styles.text}>{entry.text}</pre>
                </details>
              </li>
            );
          })}
        </ul>
      )}

      {data.pages > 1 && (
        <div className={adminStyles.pager}>
          <span className={adminStyles.muted}>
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

      <ConfirmDialog
        open={confirmClear}
        title={t('outbox.confirmTitle')}
        message={t('outbox.confirmText')}
        confirmLabel={t('outbox.empty')}
        tone="danger"
        pending={clearing}
        onConfirm={clear}
        onCancel={() => setConfirmClear(false)}
      />
    </section>
  );
}
