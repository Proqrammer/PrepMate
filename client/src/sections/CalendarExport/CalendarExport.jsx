import { useCallback, useState } from 'react';
import { CalendarArrowDown, Check, Copy, Link, RefreshCw, Trash2 } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { Callout } from '@/components/Callout/Callout';
import { Modal, ModalFooter } from '@/components/Modal/Modal';
import { PageLoader } from '@/components/Spinner/Spinner';
import { ErrorState } from '@/components/ErrorState/ErrorState';
import { useFetch } from '@/hooks/useAsync';
import { useToast } from '@/hooks/useToast';
import {
  createCalendarFeed,
  downloadCalendar,
  feedUrls,
  isLocalOrigin,
  listCalendarFeeds,
  revokeCalendarFeed,
} from '@/services/calendar.service';
import { getErrorMessage } from '@/utils/errors';
import { formatDateTime } from '@/utils/formatDate';
import { Trans, useT } from '@/i18n';
import styles from './CalendarExport.module.scss';

function SubscribeDialog({ open, onClose, subjectId, subjectName, children }) {
  const t = useT();
  const toast = useToast();
  const [created, setCreated] = useState(null);
  const [pending, setPending] = useState(null);
  const [copied, setCopied] = useState(false);
  const fetcher = useCallback((signal) => listCalendarFeeds({ subjectId, signal }), [subjectId]);
  const feedsState = useFetch(fetcher, { enabled: open });
  const local = isLocalOrigin();
  const feed = (feedsState.data ?? []).find((f) => (subjectId ? f.subjectId === subjectId : f.scope === 'all')) ?? null;
  const urls = created ? feedUrls(created.path) : null;
  const scopeLabel = subjectId ? `“${subjectName}”` : t('calendar.allSubjects');

  const create = async () => {
    setPending('create');
    try {
      const result = await createCalendarFeed(subjectId ?? null);
      setCreated(result);
      setCopied(false);
      feedsState.reload();
    } catch (error) {
      toast.error(getErrorMessage(error, t('calendar.createFailed')));
    } finally {
      setPending(null);
    }
  };

  const revoke = async () => {
    if (!feed) return;
    setPending('revoke');
    try {
      await revokeCalendarFeed(feed.id);
      setCreated(null);
      feedsState.reload();
      toast.success(t('calendar.turnedOff'));
    } catch (error) {
      toast.error(getErrorMessage(error, t('calendar.turnOffFailed')));
    } finally {
      setPending(null);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(urls.https);
      setCopied(true);
    } catch {
      toast.error(t('calendar.copyFailed'));
    }
  };

  const close = () => {
    setCreated(null);
    onClose();
  };

  let body;
  if (feedsState.initialLoading) body = <PageLoader label={t('calendar.loading')} />;
  else if (feedsState.error && !feedsState.data) {
    body = <ErrorState title={t('calendar.failed')} error={feedsState.error} onRetry={feedsState.reload} />;
  } else {
    body = (
      <div className={styles.dialogBody}>
        <p className={styles.lead}>
          {t('calendar.intro', { scope: scopeLabel })}
        </p>

        {local && (
          <Callout tone="warning" title={t('calendar.needsInternet')}>
            <Trans k="calendar.localOnly" values={{ host: window.location.host }} />
          </Callout>
        )}

        {created ? (
          <div className={styles.created}>
            <label className={styles.urlLabel} htmlFor="calendar-feed-url">
              {t('calendar.yourAddress')}
            </label>
            <div className={styles.urlRow}>
              <input id="calendar-feed-url" className={styles.url} readOnly value={urls.https} onFocus={(e) => e.target.select()} />
              <Button variant="secondary" icon={copied ? Check : Copy} onClick={copy} data-autofocus>
                {copied ? t('calendar.copied') : t('calendar.copy')}
              </Button>
            </div>
            <p className={styles.once}>
              {t('calendar.copyNow')}
            </p>
            <ul className={styles.howto}>
              <li>
                <Trans k="calendar.howGoogle" />
              </li>
              <li>
                <Trans k="calendar.howOutlook" />
              </li>
              <li>
                <Trans k="calendar.howApple" components={{ link: <a href={urls.webcal} className={styles.inlineLink} /> }} />
              </li>
            </ul>
          </div>
        ) : feed ? (
          <div className={styles.status}>
            <p>
              <strong>{t('calendar.active')}</strong>{' '}
              {t(feed.tokenHint ? 'calendar.createdHint' : 'calendar.created', { date: formatDateTime(feed.createdAt), hint: feed.tokenHint })}{' '}
              {feed.lastUsedAt ? t('calendar.lastChecked', { date: formatDateTime(feed.lastUsedAt), count: feed.useCount }) : t('calendar.notUsed')}
            </p>
            <p className={styles.muted}>{t('calendar.lost')}</p>
          </div>
        ) : (
          <p className={styles.muted}>{t('calendar.noLink')}</p>
        )}
      </div>
    );
  }

  return (
    <Modal open={open} onClose={close} title={t('calendar.title')} size="md" dismissible={!pending}>
      {children}
      {body}
      <ModalFooter>
        {feed && (
          <Button variant="dangerGhost" icon={Trash2} onClick={revoke} loading={pending === 'revoke'} disabled={Boolean(pending)}>
            {t('calendar.turnOff')}
          </Button>
        )}
        <Button
          variant={created ? 'secondary' : 'primary'}
          icon={feed || created ? RefreshCw : Link}
          onClick={create}
          loading={pending === 'create'}
          disabled={Boolean(pending) || !feedsState.data}
        >
          {feed || created ? t('calendar.createNew') : t('calendar.createPrivate')}
        </Button>
        {created && <Button onClick={close} disabled={Boolean(pending)}>{t('common.done')}</Button>}
      </ModalFooter>
    </Modal>
  );
}

/** Downloads the .ics file of one subject or of all: [download, downloading]. */
function useCalendarFile(subjectId) {
  const t = useT();
  const toast = useToast();
  const [downloading, setDownloading] = useState(false);
  const download = async () => {
    setDownloading(true);
    try {
      const { filename, eventCount } = await downloadCalendar(subjectId);
      toast.success(
        eventCount
          ? t('calendar.downloaded', { name: filename, count: eventCount })
          : t('calendar.downloadedEmpty', { name: filename }),
      );
    } catch (error) {
      toast.error(getErrorMessage(error, t('calendar.fileFailed')));
    } finally {
      setDownloading(false);
    }
  };
  return [download, downloading];
}

/** The same two ways in one window: the file, or a link that keeps the calendar up to date. */
export function CalendarDialog({ subjectId, ...dialog }) {
  const t = useT();
  const [download, downloading] = useCalendarFile(subjectId);
  return (
    <SubscribeDialog subjectId={subjectId} {...dialog}>
      <Button variant="secondary" icon={CalendarArrowDown} onClick={download} loading={downloading} className={styles.file}>
        {t('calendar.download')}
      </Button>
    </SubscribeDialog>
  );
}

/**
 * "Add to calendar" actions (R3-1): download the .ics file of one subject (`subjectId`) or of all
 * subjects, and manage the private subscription link.
 */
export function CalendarExport({ subjectId = null, subjectName = '', size = 'sm', className }) {
  const t = useT();
  const [download, downloading] = useCalendarFile(subjectId);
  const [subscribing, setSubscribing] = useState(false);

  return (
    <div className={[styles.actions, className].filter(Boolean).join(' ')} role="group" aria-label={t('calendar.addToCalendar')}>
      <Button variant="secondary" size={size} icon={CalendarArrowDown} onClick={download} loading={downloading}>
        {subjectId ? t('calendar.download') : t('calendar.calendarIcs')}
      </Button>
      <Button variant="ghost" size={size} icon={Link} onClick={() => setSubscribing(true)}>
        {t('calendar.subscribe')}
      </Button>
      <SubscribeDialog open={subscribing} onClose={() => setSubscribing(false)} subjectId={subjectId} subjectName={subjectName} />
    </div>
  );
}
