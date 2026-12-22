import { useEffect, useState } from 'react';
import { RefreshCw, WifiOff } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { applyUpdate, onUpdateAvailable } from '@/pwa/register';
import { onNetworkChange } from '@/pwa/networkStatus';
import { Trans, useT } from '@/i18n';
import styles from './AppStatus.module.scss';

/** Offline banner and "New version available" prompt (W2-B #10), shown on every page. */
export function AppStatus() {
  const t = useT();
  const [online, setOnline] = useState(true);
  const [update, setUpdate] = useState(false);

  useEffect(() => {
    const stopNetwork = onNetworkChange((offline) => setOnline(!offline));
    const stopUpdate = onUpdateAvailable(setUpdate);
    return () => {
      stopNetwork();
      stopUpdate();
    };
  }, []);

  if (online && !update) return null;

  return (
    <div className={styles.stack}>
      {!online && (
        <div className={styles.offline} role="status">
          <WifiOff aria-hidden="true" />
          <p>
            <Trans k="appStatus.offline" />
          </p>
        </div>
      )}
      {update && (
        <div className={styles.update} role="status">
          <RefreshCw aria-hidden="true" />
          <p>{t('appStatus.newVersion')}</p>
          <Button size="sm" variant="accent" onClick={applyUpdate}>
            {t('appStatus.reload')}
          </Button>
        </div>
      )}
    </div>
  );
}
