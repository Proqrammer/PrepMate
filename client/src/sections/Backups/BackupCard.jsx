import { useCallback, useEffect, useState } from 'react';
import { DatabaseBackup, RotateCcw } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { Callout } from '@/components/Callout/Callout';
import { ConfirmDialog } from '@/components/ConfirmDialog/ConfirmDialog';
import { Spinner } from '@/components/Spinner/Spinner';
import { useToast } from '@/hooks/useToast';
import { createBackup, getBackups, restoreBackup } from '@/services/backup.service';
import { getErrorMessage } from '@/utils/errors';
import { formatBytes } from '@/utils/files';
import { formatDateTime } from '@/utils/formatDate';
import { useT } from '@/i18n';
import card from '@/sections/AccountSettings/AccountSettings.module.scss';
import styles from './BackupCard.module.scss';

/** Account → Your data, for the administrator of this computer: daily backups and going back to one. */
export function BackupCard() {
  const t = useT();
  const toast = useToast();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [chosen, setChosen] = useState(null);
  const [restoring, setRestoring] = useState(false);

  const load = useCallback((options) => getBackups(options).then(setData), []);
  useEffect(() => {
    const abort = new AbortController();
    load({ signal: abort.signal }).catch((err) => {
      if (!abort.signal.aborted) setError(getErrorMessage(err));
    });
    return () => abort.abort();
  }, [load]);

  const save = async () => {
    setSaving(true);
    try {
      await createBackup();
      await load();
      toast.success(t('backups.saved'));
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
    setSaving(false);
  };

  const restore = async () => {
    setRestoring(true);
    try {
      await restoreBackup(chosen.name);
      window.location.reload(); // everything on the page is from before
    } catch (err) {
      toast.error(getErrorMessage(err));
      setRestoring(false);
      setChosen(null);
    }
  };

  return (
    <section className={card.card} aria-labelledby="backups-title">
      <div className={card.cardHead}>
        <h2 id="backups-title" className={card.cardTitle}>
          {t('backups.title')}
        </h2>
        <p className={card.cardText}>{t('backups.intro')}</p>
      </div>
      {error && <Callout tone="danger">{error}</Callout>}
      {!data && !error && <Spinner />}
      {data && (
        <>
          <p className={styles.folder}>
            {t('backups.folder')} <code>{data.folder}</code>
          </p>
          {data.backups.length ? (
            <ul className={styles.list} role="list">
              {data.backups.map((backup) => (
                <li key={backup.name}>
                  <span>
                    <strong>{formatDateTime(backup.createdAt)}</strong> <span className={styles.size}>{formatBytes(backup.size)}</span>
                  </span>
                  <Button variant="ghost" size="sm" icon={RotateCcw} onClick={() => setChosen(backup)} aria-label={t('backups.restoreOf', { date: formatDateTime(backup.createdAt) })}>
                    {t('backups.restore')}
                  </Button>
                </li>
              ))}
            </ul>
          ) : (
            <p className={card.cardText}>{t('backups.empty')}</p>
          )}
          <div className={card.actions}>
            <Button icon={DatabaseBackup} onClick={save} loading={saving}>
              {t('backups.now')}
            </Button>
          </div>
        </>
      )}
      <ConfirmDialog
        open={Boolean(chosen)}
        title={t('backups.restoreTitle')}
        message={chosen ? t('backups.restoreText', { date: formatDateTime(chosen.createdAt) }) : ''}
        confirmLabel={t('backups.restore')}
        pending={restoring}
        onConfirm={restore}
        onCancel={() => setChosen(null)}
      />
    </section>
  );
}
