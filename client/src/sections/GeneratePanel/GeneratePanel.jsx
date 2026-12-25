import { useState } from 'react';
import { BookOpenCheck, RefreshCw, RotateCcw, WifiOff } from 'lucide-react';
import { Checkbox } from '@/components/Checkbox/Checkbox';
import { Button } from '@/components/Button/Button';
import { Callout } from '@/components/Callout/Callout';
import { Fold } from '@/components/Fold/Fold';
import { ProgressBar } from '@/components/ProgressBar/ProgressBar';
import { ConfirmDialog } from '@/components/ConfirmDialog/ConfirmDialog';
import { SegmentedControl } from '@/components/SegmentedControl/SegmentedControl';
import { useToast } from '@/hooks/useToast';
import { startGeneration } from '@/services/generation.service';
import { getSubject } from '@/services/subjects.service';
import { formatDateTime } from '@/utils/formatDate';
import { getErrorDetails, getErrorMessage, getErrorStatus } from '@/utils/errors';
import { formatPercent, t, Trans, useT } from '@/i18n';
import { serverText } from '@/i18n/serverText';
import styles from './GeneratePanel.module.scss';

const PARTS = [
  { id: 'notes', get label() { return t('generate.parts.notes'); } },
  { id: 'questions', get label() { return t('generate.parts.questions'); } },
  { id: 'plan', get label() { return t('subject.tabs.plan'); } },
];

/** Once there is a pack, a closed row that says how old it is; before that and while something happens, a card. */
function Panel({ quiet, date, active, children }) {
  const t = useT();
  if (quiet) {
    return (
      <Fold icon={BookOpenCheck} title={t('generate.regenerate')} hint={t('generate.lastGenerated', { date: formatDateTime(date) })}>
        {children}
      </Fold>
    );
  }
  return (
    <section className={styles.panel} aria-labelledby="generate-title" aria-busy={active}>
      {children}
    </section>
  );
}

/**
 * Start and follow study-pack generation. Polling state comes from the parent
 * (useJobPolling) so progress survives switching tabs.
 */
export function GeneratePanel({ subject, readyCount, polling, autoFailed = false }) {
  const t = useT();
  const toast = useToast();
  const { job, active, stalled, track, resume } = polling;
  const [parts, setParts] = useState(() => PARTS.map((part) => part.id));
  const [starting, setStarting] = useState(false);
  const [limitMessage, setLimitMessage] = useState('');
  const [startError, setStartError] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  // Notes editing (#5): keep the student's edited topics when regenerating notes (default).
  const [keepEdits, setKeepEdits] = useState('keep');

  const generatedBefore = Boolean(subject.lastGeneratedAt);
  const canGenerate = readyCount > 0 && !active && !starting && parts.length > 0;

  const togglePart = (id) => {
    setParts((current) => (current.includes(id) ? current.filter((part) => part !== id) : [...current, id]));
  };

  const attachToRunningJob = async (error) => {
    const detailsJob = getErrorDetails(error)?.job;
    if (detailsJob?.id) {
      track(detailsJob);
    } else {
      const { latestJob } = await getSubject(subject.id);
      track(latestJob ?? null);
    }
    toast.info(t('generate.alreadyRunning'));
  };

  const generate = async () => {
    setConfirmOpen(false);
    setStarting(true);
    setLimitMessage('');
    setStartError('');
    try {
      const allParts = parts.length === PARTS.length;
      const newJob = await startGeneration(subject.id, allParts ? undefined : parts, { keepEdits: keepEdits === 'keep' });
      track(newJob);
    } catch (error) {
      const status = getErrorStatus(error);
      if (status === 409) {
        await attachToRunningJob(error).catch((attachError) => setStartError(getErrorMessage(attachError)));
      } else if (status === 429) {
        setLimitMessage(
          getErrorMessage(error, t('generate.limitReached')),
        );
      } else {
        setStartError(getErrorMessage(error));
      }
    } finally {
      setStarting(false);
    }
  };

  const handleClick = () => {
    if (generatedBefore) setConfirmOpen(true);
    else generate();
  };

  const failed = job?.status === 'failed' && !active;

  const quiet = generatedBefore && !active && !failed && !limitMessage && !startError;

  // The pack is made by itself (SubjectView): before that there is nothing to press here.
  if (!generatedBefore && !active && !failed && !limitMessage && !startError && !autoFailed) return null;

  return (
    <Panel quiet={quiet} date={subject.lastGeneratedAt} active={active}>
      {!quiet && (
        <div className={styles.head}>
          <span className={styles.iconWrap} aria-hidden="true">
            <BookOpenCheck />
          </span>
          <div>
            <h2 id="generate-title" className={styles.title}>
              {t('generate.title')}
            </h2>
            <p className={styles.subtitle}>
              {generatedBefore ? t('generate.lastGenerated', { date: formatDateTime(subject.lastGeneratedAt) }) : t('generate.never')}
            </p>
          </div>
        </div>
      )}

      {active ? (
        <div className={styles.progress}>
          <ProgressBar
            value={job.status === 'queued' && !job.progress ? null : job.progress}
            label={serverText(job.step) || (job.status === 'queued' ? t('generate.queued') : t('generate.working'))}
            showValue={job.status === 'running'}
            tone="accent"
            valueText={`${formatPercent((job.progress ?? 0) / 100)} — ${serverText(job.step ?? '')}`}
          />
          <p className={styles.hint} aria-live="polite">
            {job.status === 'queued'
              ? t('generate.queuedHint')
              : t('generate.workingHint')}
          </p>
          {stalled && (
            <Callout tone="warning" icon={WifiOff} title={t('generate.pausedTitle')}>
              <p>{t('generate.pausedText')}</p>
              <Button variant="secondary" size="sm" icon={RefreshCw} onClick={resume} className={styles.inlineAction}>
                {t('generate.checkAgain')}
              </Button>
            </Callout>
          )}
        </div>
      ) : (
        <>
          {failed && (
            <Callout tone="danger" title={t('generate.failedTitle')} role="alert">
              <p>{serverText(job.error) || t('generate.failedText')}</p>
              <Button
                variant="secondary"
                size="sm"
                icon={RotateCcw}
                onClick={generate}
                loading={starting}
                disabled={readyCount === 0}
                className={styles.inlineAction}
              >
                {t('generate.retry')}
              </Button>
            </Callout>
          )}

          {limitMessage && (
            <Callout tone="warning" title={t('generate.limitTitle')} role="alert">
              {limitMessage}
            </Callout>
          )}
          {startError && (
            <Callout tone="danger" role="alert">
              {startError}
            </Callout>
          )}

          {readyCount === 0 ? (
            <p className={styles.hint}>{t('generate.needMaterial')}</p>
          ) : (
            generatedBefore && <p className={styles.hint}>{t('generate.regenerateNote')}</p>
          )}

          {generatedBefore && (
            <fieldset className={styles.parts} disabled={readyCount === 0}>
              <legend className={styles.partsLegend}>{t('common.include')}</legend>
              {PARTS.map((part) => (
                <label key={part.id} className={styles.part}>
                  <Checkbox checked={parts.includes(part.id)} onChange={() => togglePart(part.id)} />
                  <span>{part.label}</span>
                </label>
              ))}
              {parts.length === 0 && <p className={styles.partsError}>{t('generate.chooseOne')}</p>}
            </fieldset>
          )}

          <Button
            size="lg"
            fullWidth={!generatedBefore}
            icon={generatedBefore ? RefreshCw : BookOpenCheck}
            onClick={handleClick}
            loading={starting}
            disabled={!canGenerate}
            variant={generatedBefore ? 'secondary' : 'accent'}
          >
            {generatedBefore ? t('generate.regenerate') : t('generate.generate')}
          </Button>
        </>
      )}

      <ConfirmDialog
        open={confirmOpen}
        title={t('generate.confirmTitle')}
        message={t('generate.confirmText')}
        confirmLabel={t('generate.confirmLabel')}
        tone="primary"
        onConfirm={generate}
        onCancel={() => setConfirmOpen(false)}
      >
        {parts.includes('notes') && (
          <SegmentedControl
            legend={t('generate.editedTopics')}
            name="keep-edits"
            value={keepEdits}
            onChange={setKeepEdits}
            options={[
              { value: 'keep', label: t('generate.keepEdits') },
              { value: 'replace', label: t('generate.replaceAll') },
            ]}
            className={styles.keepEdits}
          />
        )}
        {parts.includes('notes') && (
          <p className={styles.hint}>
            {keepEdits === 'keep'
              ? t('generate.keepHint')
              : t('generate.replaceHint')}
          </p>
        )}
      </ConfirmDialog>
    </Panel>
  );
}

/** Slim progress strip shown above other tabs while a generation job runs. */
export function JobProgressBanner({ job, onOpen }) {
  const t = useT();
  return (
    <div className={styles.banner} role="status">
      <BookOpenCheck className={styles.bannerIcon} aria-hidden="true" />
      <div className={styles.bannerBody}>
        <p className={styles.bannerText}>
          <Trans k="generate.building" values={{ step: <span>{serverText(job.step)}</span> }} />
        </p>
        <ProgressBar value={job.status === 'queued' && !job.progress ? null : job.progress} size="sm" tone="accent" />
      </div>
      <Button variant="ghost" size="sm" onClick={onOpen}>
        {t('generate.details')}
      </Button>
    </div>
  );
}
