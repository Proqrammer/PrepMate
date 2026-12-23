import { useEffect, useId, useState } from 'react';
import { Bell, BellOff, BellRing, Check, ChevronDown, Download, Languages, MonitorDown, Palette, Save, Target, Timer } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { Input } from '@/components/Input/Input';
import { SegmentedControl } from '@/components/SegmentedControl/SegmentedControl';
import { LanguageSelect } from '@/components/LanguageSelect/LanguageSelect';
import { ThemeToggle } from '@/components/ThemeToggle/ThemeToggle';
import { usePreferences } from '@/hooks/usePreferences';
import { useToast } from '@/hooks/useToast';
import { getErrorMessage } from '@/utils/errors';
import { notificationPermission, requestNotificationPermission, showLocalNotification } from '@/pwa/notify';
import { isStandalone, onInstallAvailable, promptInstall } from '@/pwa/install';
import { SettingBlock, SettingRow, SettingsCard, SettingsFooter, Switch } from '@/sections/AccountSettings/SettingsCard';
import { currentPush } from '@/pwa/push';
import { sendTestPush } from '@/services/push.service';
import { DevicePush } from './DevicePush';
import { formatWith, t, Trans, useT } from '@/i18n';
import styles from './StudyPreferences.module.scss';

const DAYS = [1, 2, 3, 4, 5, 6, 0]; // Monday first, values like Date#getDay()
// 4 January 2026 was a Sunday.
const dayLabel = (value) => formatWith({ weekday: 'short', timeZone: 'UTC' }, new Date(Date.UTC(2026, 0, 4 + value)));

const toInt = (value) => (value === '' ? '' : Math.trunc(Number(value)));
const inRange = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;

function NumberRow({ label, value, onChange, min, max, error, suffix }) {
  const id = useId();
  return (
    <SettingRow inline label={label} htmlFor={id}>
      <Input
        id={id}
        className={styles.number}
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        value={value}
        onChange={(event) => onChange(toInt(event.target.value))}
        error={error}
        endAdornment={suffix ? <span className={styles.suffix}>{suffix}</span> : undefined}
      />
    </SettingRow>
  );
}

function SwitchRow({ label, checked, onChange }) {
  const id = useId();
  return (
    <SettingRow inline label={label} htmlFor={id}>
      <Switch id={id} checked={checked} onChange={(event) => onChange(event.target.checked)} />
    </SettingRow>
  );
}

function usePermission() {
  const [permission, setPermission] = useState(notificationPermission);
  const ask = async () => {
    const result = await requestNotificationPermission();
    setPermission(result);
    return result;
  };
  return [permission, ask];
}

const PERMISSION_TEXT = {
  get granted() { return t('prefs.permission.granted'); },
  get denied() { return t('prefs.permission.denied'); },
  get default() { return t('prefs.permission.default'); },
  get unsupported() { return t('prefs.permission.unsupported'); },
};

function GoalForm() {
  const t = useT();
  const { preferences, updatePreferences } = usePreferences();
  const toast = useToast();
  const [goal, setGoal] = useState(preferences.dailyGoal);
  const [saving, setSaving] = useState(false);

  const errors = {
    flashcards: inRange(goal.flashcards, 0, 1000) ? null : t('prefs.range', { min: '0', max: '1000' }),
    questions: inRange(goal.questions, 0, 500) ? null : t('prefs.range', { min: '0', max: '500' }),
    minutes: inRange(goal.minutes, 0, 720) ? null : t('prefs.range', { min: '0', max: '720' }),
  };
  const empty = !errors.flashcards && !errors.questions && !errors.minutes && !goal.flashcards && !goal.questions && !goal.minutes;
  const invalid = Object.values(errors).some(Boolean) || empty;
  const dirty = JSON.stringify(goal) !== JSON.stringify(preferences.dailyGoal);

  const save = async (event) => {
    event.preventDefault();
    if (invalid || !dirty) return;
    setSaving(true);
    try {
      await updatePreferences({ dailyGoal: goal });
      toast.success(t('prefs.goal.saved'));
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={save} noValidate>
      <NumberRow label={t('subject.tabs.flashcards')} value={goal.flashcards} min={0} max={1000} onChange={(v) => setGoal((g) => ({ ...g, flashcards: v }))} error={errors.flashcards} />
      <NumberRow label={t('generate.parts.questions')} value={goal.questions} min={0} max={500} onChange={(v) => setGoal((g) => ({ ...g, questions: v }))} error={errors.questions} />
      <NumberRow label={t('prefs.goal.minutes')} value={goal.minutes} min={0} max={720} onChange={(v) => setGoal((g) => ({ ...g, minutes: v }))} error={errors.minutes} />
      <SettingRow label={t('prefs.goal.mode')} ownLabel>
        <SegmentedControl
          className={styles.ownLegend}
          legend={t('prefs.goal.mode')}
          value={goal.mode}
          onChange={(mode) => setGoal((g) => ({ ...g, mode }))}
          options={[
            { value: 'any', label: t('prefs.goal.any') },
            { value: 'all', label: t('prefs.goal.all') },
          ]}
        />
      </SettingRow>
      <SettingsFooter
        note={
          <>
            {empty && <p className={styles.error}>{t('prefs.goal.needOne')}</p>}
            <p>{t('prefs.goal.help')}</p>
          </>
        }
      >
        <Button type="submit" icon={Save} loading={saving} disabled={invalid || !dirty}>
          {t('prefs.goal.save')}
        </Button>
      </SettingsFooter>
    </form>
  );
}

function ReminderForm() {
  const t = useT();
  const { preferences, updatePreferences } = usePreferences();
  const toast = useToast();
  const [reminder, setReminder] = useState(preferences.reminder);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [permission, askPermission] = usePermission();
  const timeId = useId();
  const PermissionIcon = permission === 'denied' || permission === 'unsupported' ? BellOff : Bell;

  const dirty = JSON.stringify(reminder) !== JSON.stringify(preferences.reminder);
  const invalid = reminder.enabled && (!/^([01]\d|2[0-3]):[0-5]\d$/.test(reminder.time) || !reminder.days.length);

  const toggleDay = (day) =>
    setReminder((r) => ({ ...r, days: r.days.includes(day) ? r.days.filter((d) => d !== day) : [...r.days, day].sort((a, b) => a - b) }));

  const save = async (event) => {
    event.preventDefault();
    if (invalid || !dirty) return;
    setSaving(true);
    try {
      if (reminder.enabled && permission === 'default') await askPermission();
      await updatePreferences({ reminder });
      toast.success(reminder.enabled ? t('prefs.reminder.set', { time: reminder.time }) : t('prefs.reminder.off'));
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const runTest = async () => {
    const result = permission === 'granted' ? 'granted' : await askPermission();
    if (result !== 'granted') {
      toast.info(t('prefs.reminder.inAppOnly'));
      return;
    }
    const push = await currentPush();
    if (push) {
      await sendTestPush(push.endpoint).catch((error) => toast.error(getErrorMessage(error)));
      return;
    }
    const shown = await showLocalNotification(t('prefs.reminder.testTitle'), { body: t('prefs.reminder.testBody'), tag: 'prepmate-test' });
    if (!shown) toast.error(t('prefs.reminder.testFailed'));
  };

  const test = async () => {
    setTesting(true);
    try {
      await runTest();
    } finally {
      setTesting(false);
    }
  };

  return (
    <form onSubmit={save} noValidate>
      <SwitchRow label={t('prefs.reminder.enable')} checked={reminder.enabled} onChange={(enabled) => setReminder((r) => ({ ...r, enabled }))} />
      <SettingRow inline label={t('prefs.reminder.time')} htmlFor={timeId}>
        <Input
          id={timeId}
          type="time"
          value={reminder.time}
          onChange={(event) => setReminder((r) => ({ ...r, time: event.target.value }))}
          disabled={!reminder.enabled}
          className={styles.time}
        />
      </SettingRow>
      <SettingRow label={t('prefs.reminder.days')} ownLabel>
        <fieldset className={styles.days} disabled={!reminder.enabled}>
          <legend className="visually-hidden">{t('prefs.reminder.days')}</legend>
          {DAYS.map((day) => (
            <label key={day} className={styles.day}>
              <input type="checkbox" checked={reminder.days.includes(day)} onChange={() => toggleDay(day)} />
              <span>{dayLabel(day)}</span>
            </label>
          ))}
        </fieldset>
      </SettingRow>
      {invalid && (
        <SettingBlock>
          <p className={styles.error}>{t('prefs.reminder.invalid')}</p>
        </SettingBlock>
      )}
      <SettingBlock className={styles.disclosure}>
        <details>
          <summary>
            {t('prefs.reminder.closedTitle')} <ChevronDown aria-hidden="true" />
          </summary>
          <ul className={styles.list}>
            <li>
              <Trans k="prefs.reminder.appOpen" />
            </li>
            <li>
              <Trans k="prefs.reminder.appClosed" />
            </li>
            <li>{t('prefs.reminder.clock')}</li>
          </ul>
        </details>
      </SettingBlock>
      <SettingsFooter
        note={
          <p className={styles.permission}>
            <PermissionIcon aria-hidden="true" /> {PERMISSION_TEXT[permission] ?? PERMISSION_TEXT.default}
          </p>
        }
      >
        <Button variant="secondary" icon={BellRing} onClick={test} loading={testing} disabled={saving || permission === 'denied' || permission === 'unsupported'}>
          {t('prefs.reminder.test')}
        </Button>
        <Button type="submit" icon={Save} loading={saving} disabled={invalid || !dirty}>
          {t('prefs.reminder.save')}
        </Button>
      </SettingsFooter>
    </form>
  );
}

function TimerForm() {
  const t = useT();
  const { preferences, updatePreferences } = usePreferences();
  const toast = useToast();
  const [timer, setTimer] = useState(preferences.pomodoro);
  const [saving, setSaving] = useState(false);
  const [, askPermission] = usePermission();

  const errors = {
    focusMin: inRange(timer.focusMin, 1, 120) ? null : t('prefs.range', { min: '1', max: '120' }),
    shortBreakMin: inRange(timer.shortBreakMin, 1, 60) ? null : t('prefs.range', { min: '1', max: '60' }),
    longBreakMin: inRange(timer.longBreakMin, 1, 90) ? null : t('prefs.range', { min: '1', max: '90' }),
    longBreakEvery: inRange(timer.longBreakEvery, 2, 12) ? null : t('prefs.range', { min: '2', max: '12' }),
  };
  const invalid = Object.values(errors).some(Boolean);
  const dirty = JSON.stringify(timer) !== JSON.stringify(preferences.pomodoro);

  const save = async (event) => {
    event.preventDefault();
    if (invalid || !dirty) return;
    setSaving(true);
    try {
      if (timer.notify && !preferences.pomodoro.notify) {
        const permission = await askPermission();
        if (permission !== 'granted') toast.info(t('timer.inAppOnly'));
      }
      await updatePreferences({ pomodoro: timer });
      toast.success(t('timer.saved'));
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const set = (key) => (value) => setTimer((t) => ({ ...t, [key]: value }));

  return (
    <form onSubmit={save} noValidate>
      <NumberRow label={t('timer.phases.focus')} suffix={t('prefs.minutesSuffix')} value={timer.focusMin} min={1} max={120} onChange={set('focusMin')} error={errors.focusMin} />
      <NumberRow label={t('timer.phases.short')} suffix={t('prefs.minutesSuffix')} value={timer.shortBreakMin} min={1} max={60} onChange={set('shortBreakMin')} error={errors.shortBreakMin} />
      <NumberRow label={t('timer.phases.long')} suffix={t('prefs.minutesSuffix')} value={timer.longBreakMin} min={1} max={90} onChange={set('longBreakMin')} error={errors.longBreakMin} />
      <NumberRow label={t('timer.longAfter')} suffix={t('timer.focusSuffix')} value={timer.longBreakEvery} min={2} max={12} onChange={set('longBreakEvery')} error={errors.longBreakEvery} />
      <SwitchRow label={t('timer.chime')} checked={timer.sound} onChange={set('sound')} />
      <SwitchRow label={t('timer.notify')} checked={timer.notify} onChange={set('notify')} />
      <SwitchRow label={t('timer.auto')} checked={timer.autoStart} onChange={set('autoStart')} />
      <SettingsFooter note={<p>{t('timer.help')}</p>}>
        <Button type="submit" icon={Save} loading={saving} disabled={invalid || !dirty}>
          {t('timer.save')}
        </Button>
      </SettingsFooter>
    </form>
  );
}

function InstallApp() {
  const t = useT();
  const [available, setAvailable] = useState(false);
  const toast = useToast();
  useEffect(() => onInstallAvailable(setAvailable), []);
  const installed = isStandalone();

  return (
    <>
      <SettingBlock className={styles.install}>
        <p>{installed ? t('prefs.install.installed') : t('prefs.install.text')}</p>
        <ul className={styles.points} role="list">
          {[t('prefs.install.offline'), t('prefs.install.removed')].map((text) => (
            <li key={text}>
              <Check aria-hidden="true" /> <span>{text}</span>
            </li>
          ))}
        </ul>
      </SettingBlock>
      {!installed && (
        <SettingsFooter note={!available && <p>{t('prefs.install.notOffered')}</p>}>
          <Button
            variant="secondary"
            icon={Download}
            disabled={!available}
            onClick={async () => {
              const outcome = await promptInstall();
              if (outcome === 'accepted') toast.success(t('prefs.install.done'));
            }}
          >
            {t('prefs.install.button')}
          </Button>
        </SettingsFooter>
      )}
    </>
  );
}

/** Account page cards (W2-B): language, appearance, daily goal, reminders, focus timer, app install. `only`: ids to show. */
export function StudyPreferences({ only }) {
  const t = useT();
  const { preferences } = usePreferences();
  // Forms reset to the saved values whenever those change (saved here, on another device or tab).
  const keyOf = (value) => JSON.stringify(value);
  const sections = [
    { id: 'language', icon: Languages, title: t('prefs.sections.language'), text: t('prefs.sections.languageText'), action: <LanguageSelect className={styles.language} /> },
    {
      id: 'appearance',
      icon: Palette,
      title: t('prefs.sections.appearance'),
      text: t('prefs.sections.appearanceText'),
      body: (
        <SettingBlock>
          <ThemeToggle />
        </SettingBlock>
      ),
    },
    { id: 'daily-goal', icon: Target, title: t('prefs.sections.goal'), text: t('prefs.sections.goalText'), body: <GoalForm key={keyOf(preferences.dailyGoal)} /> },
    { id: 'reminders', icon: Bell, title: t('prefs.sections.reminder'), text: t('prefs.sections.reminderText'), body: (
        <>
          <ReminderForm key={keyOf(preferences.reminder)} />
          <DevicePush />
        </>
      ) },
    { id: 'focus-timer', icon: Timer, title: t('timer.title'), text: t('prefs.sections.timerText'), body: <TimerForm key={keyOf(preferences.pomodoro)} /> },
    { id: 'install', icon: MonitorDown, title: t('prefs.sections.install'), text: t('prefs.sections.installText'), body: <InstallApp /> },
  ];
  return sections
    .filter((section) => only.includes(section.id))
    .map(({ id, body, ...section }) => (
      <SettingsCard key={id} id={id} titleId={`${id}-title`} {...section}>
        {body}
      </SettingsCard>
    ));
}
