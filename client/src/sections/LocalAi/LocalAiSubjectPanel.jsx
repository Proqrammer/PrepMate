import { useState } from 'react';
import { ChevronDown, Cpu, Languages, Pause, RefreshCw } from 'lucide-react';
import { Badge } from '@/components/Badge/Badge';
import { Button } from '@/components/Button/Button';
import { Callout } from '@/components/Callout/Callout';
import { ProgressBar } from '@/components/ProgressBar/ProgressBar';
import { useToast } from '@/hooks/useToast';
import { getErrorMessage } from '@/utils/errors';
import { languageLabel } from '@/utils/languages';
import { runPercent, stateText } from '@/utils/localAi';
import { cx } from '@/utils/cx';
import { t, Trans, useT } from '@/i18n';
import { serverText } from '@/i18n/serverText';
import styles from './LocalAi.module.scss';

const STATE_TONE = { ready: 'success', not_reachable: 'warning', model_missing: 'warning', off: 'neutral' };
const RUN_TONE = { completed: 'success', partial: 'warning', failed: 'danger', skipped: 'info', cancelled: 'info', interrupted: 'warning' };
const RUN_TITLE = {
  get completed() { return t('localAi.run.completed'); },
  get partial() { return t('localAi.run.partial'); },
  get failed() { return t('localAi.run.failed'); },
  get skipped() { return t('localAi.run.skipped'); },
  get cancelled() { return t('localAi.run.cancelled'); },
  get interrupted() { return t('localAi.run.interrupted'); },
};

/**
 * R3-C: a subject's local-AI card — status, progress ("Translating with local AI (3/15)"), Skip,
 * "Translate now" and the per-subject switches. `compact` (next to the study pack panel) hides the
 * switches; `collapsible` (above the notes) is one line that opens, so the text comes first.
 * Renders nothing when the local AI is not used on this server and never was.
 */
export function LocalAiSubjectPanel({ localAi, compact = false, collapsible = false, className }) {
  const t = useT();
  const toast = useToast();
  const [busy, setBusy] = useState(null);
  const [opened, setOpened] = useState(null); // null: open while it works
  const { info, active } = localAi;
  if (!localAi.visible || !info) return null;
  const { run, settings, state, enabled } = info;
  const language = languageLabel(info.language);

  const act = (name, action, success) => async () => {
    setBusy(name);
    try {
      await action();
      if (success) toast.success(success);
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setBusy(null);
    }
  };

  const toggle = (key) => (event) =>
    act(key, () => localAi.updateSettings({ [key]: event.target.checked }), null)();

  const ready = state === 'ready';
  const nothingOn = !settings.translate && !settings.simple;
  const runLabel = run?.status === 'queued' ? t('localAi.panel.waiting') : serverText(run?.step) || t('generate.working');

  const badge = (
    <Badge tone={STATE_TONE[enabled ? state : 'off'] ?? 'neutral'}>{stateText(enabled ? state : 'off')}</Badge>
  );
  const title = (
    <h2 id="local-ai-title" className={styles.title}>
      <Trans k="localAi.panel.title" components={{ tag: <span className={styles.free} /> }} />
    </h2>
  );

  const body = (
    <>
      {active ? (
        <div className={styles.progress}>
          <ProgressBar value={runPercent(run)} label={runLabel} tone="accent" valueText={t('localAi.panel.progress', { done: run.done, total: run.total, step: runLabel })} />
          <p className={styles.hint} aria-live="polite">
            {t('localAi.panel.background')}
          </p>
          <div className={styles.actions}>
            <Button variant="secondary" size="sm" icon={Pause} loading={busy === 'skip'} onClick={act('skip', localAi.skip, t('localAi.panel.stopped'))}>
              {t('mock.skip')}
            </Button>
          </div>
        </div>
      ) : (
        <>
          {run?.note && (
            <Callout tone={RUN_TONE[run.status] ?? 'info'} title={RUN_TITLE[run.status]}>
              <p>{serverText(run.note)}</p>
            </Callout>
          )}
          {enabled && !ready && (
            <p className={styles.hint}>
              {state === 'model_missing'
                ? t('localAi.panel.modelMissing')
                : t('localAi.panel.notRunning')}
            </p>
          )}
          {!enabled && <p className={styles.hint}>{t('localAi.panel.off')}</p>}
        </>
      )}

      {!compact && enabled && (
        <fieldset className={styles.switches} disabled={active}>
          <legend className="visually-hidden">{t('localAi.panel.forSubject')}</legend>
          <label className={styles.check}>
            <input type="checkbox" checked={settings.translate} onChange={toggle('translate')} disabled={busy === 'translate'} />
            <span>
              <Trans k="localAi.panel.translate" values={{ language }} components={{ muted: <span className={styles.muted} /> }} />
            </span>
          </label>
          <label className={styles.check}>
            <input type="checkbox" checked={settings.simple} onChange={toggle('simple')} disabled={busy === 'simple'} />
            <span>{t('localAi.panel.simple')}</span>
          </label>
        </fieldset>
      )}

      {enabled && !active && (
        <div className={styles.actions}>
          <Button
            variant={run && ['interrupted', 'cancelled', 'partial', 'skipped'].includes(run.status) ? 'primary' : 'secondary'}
            size="sm"
            icon={run && ['interrupted', 'cancelled', 'partial'].includes(run.status) ? RefreshCw : Languages}
            loading={busy === 'start'}
            disabled={!ready || nothingOn}
            onClick={act('start', localAi.start, t('localAi.panel.started'))}
            title={!ready ? t('localAi.panel.startOllama') : nothingOn ? t('localAi.panel.turnOn') : undefined}
          >
            {run && ['interrupted', 'cancelled', 'partial'].includes(run.status) ? t('localAi.panel.continue') : t('localAi.panel.translateNow')}
          </Button>
        </div>
      )}
    </>
  );

  if (collapsible) {
    const news = active ? runLabel : run?.status !== 'completed' && RUN_TITLE[run?.status];
    return (
      <section className={cx(styles.bar, className)} aria-labelledby="local-ai-title" aria-busy={active}>
        <details open={opened ?? active} onToggle={(event) => event.currentTarget.open !== (opened ?? active) && setOpened(event.currentTarget.open)}>
          <summary className={styles.barHead}>
            <Cpu className={styles.barIcon} aria-hidden="true" />
            {title}
            {news && <span className={styles.news}>{news}</span>}
            {badge}
            <ChevronDown className={styles.barChevron} aria-hidden="true" />
          </summary>
          <div className={styles.barBody}>
            <p className={styles.subtitle}>{t('localAi.panel.subtitle')}</p>
            {body}
          </div>
        </details>
      </section>
    );
  }

  return (
    <section className={cx(styles.panel, className)} aria-labelledby="local-ai-title" aria-busy={active}>
      <div className={styles.head}>
        <span className={styles.iconWrap} aria-hidden="true">
          <Cpu />
        </span>
        <div className={styles.headText}>
          {title}
          <p className={styles.subtitle}>{t('localAi.panel.subtitle')}</p>
        </div>
        {badge}
      </div>
      {body}
    </section>
  );
}
