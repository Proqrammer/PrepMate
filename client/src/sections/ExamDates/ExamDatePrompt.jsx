import { useState } from 'react';
import { CalendarClock, CalendarPlus } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { Input } from '@/components/Input/Input';
import { Callout } from '@/components/Callout/Callout';
import { Modal, ModalFooter } from '@/components/Modal/Modal';
import { useToast } from '@/hooks/useToast';
import { updateSubject } from '@/services/subjects.service';
import { todayInputValue } from '@/utils/formatDate';
import { cx } from '@/utils/cx';
import { getErrorMessage } from '@/utils/errors';
import { readJSON, writeJSON } from '@/utils/storage';
import { useT } from '@/i18n';
import styles from './ExamDatePrompt.module.scss';

const LATER_KEY = 'prepmate:exam-dates-later';
const LATER_DAYS = 7;

/** Asked again after a week, or as soon as there is a subject the student was not asked about. */
const isPostponed = (subjects) => {
  const later = readJSON(LATER_KEY, null);
  return Boolean(later && later.until > Date.now() && subjects.every((subject) => later.ids?.includes(subject.id)));
};

function DatesForm({ subjects, onClose, onSaved, onPendingChange }) {
  const t = useT();
  const toast = useToast();
  const [dates, setDates] = useState({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const today = todayInputValue();
  const chosen = subjects.filter((subject) => dates[subject.id]);
  const past = chosen.filter((subject) => dates[subject.id] < today);

  const save = async (event) => {
    event.preventDefault();
    if (!chosen.length || past.length) return;
    setSaving(true);
    onPendingChange(true);
    setError('');
    const saved = [];
    try {
      for (const subject of chosen) saved.push(await updateSubject(subject.id, { examDate: dates[subject.id] }));
      toast.success(t('examDates.saved'));
      onClose();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
      onPendingChange(false);
      if (saved.length) onSaved(saved);
    }
  };

  return (
    <form className={styles.form} onSubmit={save} noValidate>
      {error && (
        <Callout tone="danger" role="alert">
          {error}
        </Callout>
      )}
      {subjects.map((subject, index) => (
        <Input
          key={subject.id}
          label={subject.name}
          type="date"
          min={today}
          value={dates[subject.id] ?? ''}
          onChange={(event) => setDates((current) => ({ ...current, [subject.id]: event.target.value }))}
          error={past.includes(subject) ? t('examDates.past') : ''}
          data-autofocus={index === 0 ? true : undefined}
        />
      ))}
      <ModalFooter>
        <Button variant="secondary" onClick={onClose} disabled={saving}>
          {t('common.cancel')}
        </Button>
        <Button type="submit" loading={saving} disabled={!chosen.length || past.length > 0}>
          {t('common.saveChanges')}
        </Button>
      </ModalFooter>
    </form>
  );
}

/**
 * Asks for the exam dates that are missing: the study plan and the readiness depend on them.
 * onSaved(updatedSubjects). `postpone`: shows "Later", which hides the question for a week.
 * `children`: shown instead when there is nothing to ask.
 */
export function ExamDatePrompt({ subjects, onSaved, postpone = false, children = null }) {
  const t = useT();
  const missing = subjects.filter((subject) => !subject.examDate);
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [hidden, setHidden] = useState(() => postpone && isPostponed(missing));
  if (!missing.length || hidden) return children;

  const later = () => {
    writeJSON(LATER_KEY, { until: Date.now() + LATER_DAYS * 86_400_000, ids: missing.map((subject) => subject.id) });
    setHidden(true);
  };

  return (
    <section className={cx(styles.prompt, !postpone && styles.apart)} aria-labelledby="exam-dates-title">
      <span className={styles.icon} aria-hidden="true">
        <CalendarClock />
      </span>
      <div className={styles.text}>
        <h2 id="exam-dates-title" className={styles.title}>
          {missing.length === 1 ? t('examDates.titleOne', { name: missing[0].name }) : t('examDates.title', { count: missing.length })}
        </h2>
        <p className={styles.detail}>{t('examDates.text')}</p>
      </div>
      <div className={styles.actions}>
        <Button icon={CalendarPlus} onClick={() => setOpen(true)}>
          {t('examDates.enter')}
        </Button>
        {postpone && (
          <Button variant="ghost" onClick={later}>
            {t('examDates.later')}
          </Button>
        )}
      </div>
      <Modal open={open} onClose={() => setOpen(false)} title={t('examDates.dialogTitle')} description={t('examDates.dialogText')} size="sm" dismissible={!pending}>
        {open && <DatesForm subjects={missing} onClose={() => setOpen(false)} onSaved={onSaved} onPendingChange={setPending} />}
      </Modal>
    </section>
  );
}
