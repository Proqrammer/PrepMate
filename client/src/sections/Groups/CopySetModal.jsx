import { useState } from 'react';
import { Modal, ModalFooter } from '@/components/Modal/Modal';
import { Button } from '@/components/Button/Button';
import { Callout } from '@/components/Callout/Callout';
import { ErrorState } from '@/components/ErrorState/ErrorState';
import { SegmentedControl } from '@/components/SegmentedControl/SegmentedControl';
import { Select } from '@/components/Select/Select';
import { Spinner } from '@/components/Spinner/Spinner';
import { useFetch } from '@/hooks/useAsync';
import { listSubjects } from '@/services/subjects.service';
import { copySet } from '@/services/groups.service';
import { getErrorMessage } from '@/utils/errors';
import { t, useT } from '@/i18n';
import styles from './Groups.module.scss';

const fetchSubjects = (signal) => listSubjects({ signal });
const MODES = [
  { value: 'questions', get label() { return t('copySet.modeQuestions'); } },
  { value: 'flashcards', get label() { return t('copySet.modeFlashcards'); } },
];

/** Copies a shared set into one of the student's own subjects. */
export function CopySetModal({ open, set, onClose, onCopied }) {
  const t = useT();
  const { data: subjects, initialLoading, error: subjectsError, reload } = useFetch(fetchSubjects);
  const [subjectId, setSubjectId] = useState('');
  const [mode, setMode] = useState('questions');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(null);

  const submit = async (event) => {
    event.preventDefault();
    if (!subjectId || pending) return;
    setPending(true);
    setError(null);
    try {
      const copied = await copySet(set.id, { subjectId, mode });
      onCopied(copied, subjects.find((s) => s.id === subjectId));
    } catch (err) {
      setError(err);
      setPending(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={t('sharedSet.copyIntoSubject')} dismissible={!pending}>
      <form className={styles.form} onSubmit={submit}>
        {initialLoading ? (
          <Spinner showLabel label={t('dashboard.loading')} />
        ) : !subjects ? (
          <ErrorState title={t('dashboard.failed')} error={subjectsError} onRetry={reload} />
        ) : subjects.length ? (
          <Select
            label={t('common.subject')}
            placeholder={t('copySet.chooseSubject')}
            options={subjects.map((s) => ({ value: s.id, label: s.name }))}
            value={subjectId}
            onChange={(e) => setSubjectId(e.target.value)}
            data-autofocus
          />
        ) : (
          <Callout tone="info">{t('copySet.createFirst')}</Callout>
        )}
        <SegmentedControl legend={t('copySet.copyAs')} name="copy-mode" options={MODES} value={mode} onChange={setMode} />
        <p className={styles.muted}>
          {t(mode === 'questions' ? 'copySet.questionsHint' : 'copySet.flashcardsHint')} {t('copySet.skipHint')}
        </p>
        {error && (
          <Callout tone="danger" role="alert">
            {getErrorMessage(error)}
          </Callout>
        )}
        <ModalFooter>
          <Button variant="secondary" onClick={onClose} disabled={pending}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" loading={pending} disabled={!subjectId}>
            {t('copySet.copyCount', { count: set.itemCount })}
          </Button>
        </ModalFooter>
      </form>
    </Modal>
  );
}
