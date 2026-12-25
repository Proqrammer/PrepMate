import { useState } from 'react';
import { TriangleAlert } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { PageHeader } from '@/components/PageHeader/PageHeader';
import { ProgressBar } from '@/components/ProgressBar/ProgressBar';
import { Spinner } from '@/components/Spinner/Spinner';
import { getErrorMessage, getErrorStatus } from '@/utils/errors';
import { formatPercent, useT } from '@/i18n';
import { serverText } from '@/i18n/serverText';
import { QuestionListField } from './QuestionListField';
import { fromList, toList } from './questionList';
import { setupRunner } from './setupStore';
import styles from './Setup.module.scss';

/** What is being done now, as one sentence. */
function sentence(t, { step, number, total, reading }) {
  if (step === 'slides') return number ? t('setup.steps.slides', { number, total }) : t('setup.steps.slidesStart');
  if (step === 'reading' && reading.audio) return reading.total ? t('setup.steps.recording', reading) : t('setup.steps.recordingStart', { name: reading.name });
  if (step === 'reading') return reading.total ? t('setup.steps.scanned', reading) : t('setup.steps.scannedStart', { name: reading.name });
  if (step === 'topics') return t('setup.steps.topics');
  if (step === 'first') return t('setup.steps.first');
  if (step === 'list') return t('setup.steps.list');
  return t('setup.steps.course');
}

const FAILED = {
  course: 'setup.failed.course',
  slides: 'setup.failed.slides',
  reading: 'setup.failed.slides',
  topics: 'setup.failed.topics',
  list: 'setup.failed.list',
};

function Failure({ run, onEdit }) {
  const t = useT();
  const { phase, problem, error } = run;
  const gone = phase !== 'course' && getErrorStatus(error) === 404;
  const [list, setList] = useState(() => fromList(setupRunner.input()?.list));
  const changeList = phase === 'list' && !gone;
  const chosen = toList(list);

  return (
    <div className={styles.failure}>
      <div role="alert">
        <h2 className={styles.subtitle}>
          <TriangleAlert aria-hidden="true" />
          {t(FAILED[phase])}
        </h2>
        {problem?.files.map((file) => (
          <p key={file.name}>{t('setup.failed.file', { name: file.name, reason: file.message ? serverText(file.message) : t('common.unknownError') })}</p>
        ))}
        {problem?.kind === 'noQuestions' && <p>{t('setup.failed.noQuestions')}</p>}
        {error && <p>{getErrorMessage(error)}</p>}
      </div>
      {phase !== 'course' && !gone && <p className={styles.soft}>{t('setup.failed.kept')}</p>}
      {changeList && <QuestionListField value={list} onChange={setList} hint={t('setup.failed.otherList')} />}
      <div className={styles.actions}>
        {gone ? (
          <Button size="lg" onClick={() => onEdit()}>
            {t('setup.startAgain')}
          </Button>
        ) : (
          <Button size="lg" disabled={changeList && !chosen} onClick={() => (changeList ? setupRunner.replaceList(chosen) : setupRunner.retry())}>
            {t('common.tryAgain')}
          </Button>
        )}
        {!gone && (
          <Button variant="ghost" size="lg" onClick={() => (phase === 'course' ? onEdit() : setupRunner.skip())}>
            {phase === 'course' ? t('setup.change') : phase === 'list' ? t('setup.withoutList') : phase === 'topics' ? t('setup.withoutTopics') : t('setup.withoutFiles')}
          </Button>
        )}
      </div>
    </div>
  );
}

/** The work in progress, in plain sentences; a failed step can be tried again or left out. */
export function SetupProgress({ run, onEdit }) {
  const t = useT();
  const sending = run.step === 'slides' && run.percent > 0 && run.percent < 100;
  return (
    <div className={styles.page}>
      <PageHeader title={run.isNew ? t('setup.workingNew', { name: run.name }) : t('setup.working', { name: run.name })} />
      {run.status === 'failed' ? (
        <Failure key={run.phase} run={run} onEdit={onEdit} />
      ) : (
        <div className={styles.work}>
          <div className={styles.now}>
            <Spinner size="md" />
            <p role="status">{run.status === 'done' ? t('setup.steps.done') : sentence(t, run)}</p>
          </div>
          {sending && <ProgressBar value={run.percent} max={100} label={t('setup.steps.sent', { percent: formatPercent(run.percent / 100) })} />}
          <p className={styles.keepOpen}>{t('setup.keepOpen')}</p>
        </div>
      )}
    </div>
  );
}
