import { useCallback, useEffect, useState } from 'react';
import { DatabaseBackup, HardDrive, RotateCcw } from 'lucide-react';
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
import { SettingBlock, SettingsCard } from '@/sections/AccountSettings/SettingsCard';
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
    <SettingsCard
      titleId="backups-title"
      icon={DatabaseBackup}
      title={t('backups.title')}
      text={t('backups.intro')}
      action={
        data && (
          <Button icon={DatabaseBackup} onClick={save} loading={saving} disabled={restoring}>
            {t('backups.now')}
          </Button>
        )
      }
    >
      {(error || !data) && <SettingBlock>{error ? <Callout tone="danger">{error}</Callout> : <Spinner />}</SettingBlock>}
      {data && (
        <>
          <SettingBlock className={styles.folder}>
            <HardDrive aria-hidden="true" />
            <span>
              {t('backups.folder')} <code>{data.folder}</code>
            </span>
          </SettingBlock>
          {data.backups.length ? (
            <ul className={styles.list} role="list">
              {data.backups.map((backup) => (
                <li key={backup.name}>
                  <strong>{formatDateTime(backup.createdAt)}</strong>
                  <span className={styles.size}>{formatBytes(backup.size)}</span>
                  <Button
                    variant="ghost"
                    size="sm"
                    icon={RotateCcw}
                    onClick={() => setChosen(backup)}
                    disabled={saving || restoring}
                    aria-label={t('backups.restoreOf', { date: formatDateTime(backup.createdAt) })}
                  >
                    {t('backups.restore')}
                  </Button>
                </li>
              ))}
            </ul>
          ) : (
            <SettingBlock className={styles.none}>{t('backups.empty')}</SettingBlock>
          )}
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
    </SettingsCard>
  );
}
