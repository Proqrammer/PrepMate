import { useEffect, useId, useState } from 'react';
import { SettingBlock, SettingRow, Switch } from '@/sections/AccountSettings/SettingsCard';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import { requestNotificationPermission } from '@/pwa/notify';
import { currentPush, disablePush, enablePush, pushSupport } from '@/pwa/push';
import { getErrorMessage } from '@/utils/errors';
import { t, useT } from '@/i18n';

const PROBLEM = {
  get insecure() { return t('prefs.push.insecure'); },
  get install() { return t('prefs.push.install'); },
  get unsupported() { return t('prefs.push.unsupported'); },
};

/** Reminders on this device while PrepMate is closed. Works at once, without "Save": it belongs to the browser. */
export function DevicePush() {
  const t = useT();
  const toast = useToast();
  const { user } = useAuth();
  const id = useId();
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(true);
  const [connecting, setConnecting] = useState(false);
  const support = pushSupport();

  useEffect(() => {
    let active = true;
    currentPush().then((subscription) => {
      if (!active) return;
      setOn(Boolean(subscription));
      setBusy(false);
    });
    return () => {
      active = false;
    };
  }, []);

  const change = async (event) => {
    const wanted = event.target.checked;
    setBusy(true);
    try {
      if (!wanted) await disablePush();
      else if ((await requestNotificationPermission()) !== 'granted') {
        toast.info(t('prefs.permission.denied'));
        return;
      } else {
        setConnecting(true);
        await enablePush(user.id);
      }
      setOn(wanted);
      toast.success(wanted ? t('prefs.push.on') : t('prefs.push.off'));
    } catch (error) {
      toast.error(error?.isAxiosError ? getErrorMessage(error) : t('prefs.push.failed'));
    } finally {
      setConnecting(false);
      setBusy(false);
    }
  };

  return (
    <>
      <SettingRow inline label={t('prefs.push.label')} htmlFor={id}>
        <Switch id={id} checked={on} disabled={busy || support !== 'ok'} aria-describedby={`${id}-help`} onChange={change} />
      </SettingRow>
      <SettingBlock>
        <p id={`${id}-help`} role="status">
          {connecting ? t('prefs.push.connecting') : (PROBLEM[support] ?? t('prefs.push.help'))}
        </p>
      </SettingBlock>
    </>
  );
}
