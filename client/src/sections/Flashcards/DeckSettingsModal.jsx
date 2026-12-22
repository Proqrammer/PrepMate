import { useCallback, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { ErrorState } from '@/components/ErrorState/ErrorState';
import { Input } from '@/components/Input/Input';
import { Modal, ModalFooter } from '@/components/Modal/Modal';
import { PageLoader } from '@/components/Spinner/Spinner';
import { useFetch } from '@/hooks/useAsync';
import { getDeckSettings, updateDeckSettings } from '@/services/flashcards.service';
import { getErrorMessage, getFieldErrors } from '@/utils/errors';
import { t, useT } from '@/i18n';
import styles from './Flashcards.module.scss';

const NUMBER_FIELDS = [
  { name: 'newPerDay', get label() { return t('flashcards.settings.newPerDay'); }, min: 0, max: 9999, get hint() { return t('flashcards.settings.newPerDayHint'); } },
  { name: 'reviewsPerDay', get label() { return t('flashcards.settings.reviewsPerDay'); }, min: 0, max: 99999, get hint() { return t('flashcards.settings.reviewsPerDayHint'); } },
  { name: 'graduatingInterval', get label() { return t('flashcards.settings.graduating'); }, min: 1, max: 365, get hint() { return t('flashcards.settings.graduatingHint'); } },
  { name: 'easyInterval', get label() { return t('flashcards.settings.easy'); }, min: 1, max: 3650, get hint() { return t('flashcards.settings.easyHint'); } },
  { name: 'maximumInterval', get label() { return t('flashcards.settings.maximum'); }, min: 1, max: 36500, get hint() { return t('flashcards.settings.maximumHint'); } },
  { name: 'leechThreshold', get label() { return t('flashcards.settings.leech'); }, min: 0, max: 99, get hint() { return t('flashcards.settings.leechHint'); } },
];

const stepsToText = (steps) => (steps ?? []).join(' ');
const parseSteps = (text) =>
  text
    .split(/[\s,]+/)
    .filter(Boolean)
    .map(Number);

const toForm = (settings) => ({
  ...Object.fromEntries(NUMBER_FIELDS.map((field) => [field.name, String(settings[field.name])])),
  learningSteps: stepsToText(settings.learningSteps),
  relearningSteps: stepsToText(settings.relearningSteps),
});

function SettingsForm({ subjectId, initial, defaults, onSaved, onClose }) {
  const t = useT();
  const [values, setValues] = useState(() => toForm(initial));
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const set = (field) => (event) => {
    setValues((current) => ({ ...current, [field]: event.target.value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
  };

  const submit = async (event) => {
    event.preventDefault();
    const nextErrors = {};
    const payload = {};
    for (const field of NUMBER_FIELDS) {
      const value = Number(values[field.name]);
      if (values[field.name] === '' || !Number.isInteger(value) || value < field.min || value > field.max) {
        nextErrors[field.name] = t('flashcards.settings.wholeNumber', { min: field.min, max: field.max });
      } else payload[field.name] = value;
    }
    for (const name of ['learningSteps', 'relearningSteps']) {
      const steps = parseSteps(values[name]);
      if (steps.length > 10 || steps.some((step) => !Number.isFinite(step) || step <= 0 || step > 43200)) {
        nextErrors[name] = t('flashcards.settings.stepsInvalid');
      } else payload[name] = steps;
    }
    if (!nextErrors.easyInterval && payload.easyInterval < payload.graduatingInterval) {
      nextErrors.easyInterval = t('flashcards.settings.easyTooShort');
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;
    setSaving(true);
    setFormError('');
    try {
      const result = await updateDeckSettings(subjectId, payload);
      onSaved(result.settings);
    } catch (error) {
      const fieldErrors = getFieldErrors(error);
      setErrors(fieldErrors);
      if (!Object.keys(fieldErrors).length) setFormError(getErrorMessage(error));
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className={styles.form} noValidate>
      <div className={styles.settingsGrid}>
        {NUMBER_FIELDS.map((field, index) => (
          <Input
            key={field.name}
            label={field.label}
            type="number"
            inputMode="numeric"
            min={field.min}
            max={field.max}
            value={values[field.name]}
            onChange={set(field.name)}
            error={errors[field.name]}
            hint={field.hint}
            data-autofocus={index === 0 ? true : undefined}
          />
        ))}
        <Input
          label={t('flashcards.settings.learningSteps')}
          value={values.learningSteps}
          onChange={set('learningSteps')}
          error={errors.learningSteps}
          hint={t('flashcards.settings.learningStepsHint')}
        />
        <Input
          label={t('flashcards.settings.relearningSteps')}
          value={values.relearningSteps}
          onChange={set('relearningSteps')}
          error={errors.relearningSteps}
          hint={t('flashcards.settings.relearningStepsHint')}
        />
      </div>
      {formError && (
        <p className={styles.formError} role="alert">
          {formError}
        </p>
      )}
      <ModalFooter className={styles.settingsFooter}>
        <Button variant="ghost" icon={RotateCcw} onClick={() => setValues(toForm(defaults))} disabled={saving}>
          {t('flashcards.settings.defaults')}
        </Button>
        <Button variant="secondary" onClick={onClose} disabled={saving}>
          {t('common.cancel')}
        </Button>
        <Button type="submit" loading={saving}>
          {t('flashcards.settings.save')}
        </Button>
      </ModalFooter>
    </form>
  );
}

function SettingsLoader({ subjectId, onSaved, onClose }) {
  const t = useT();
  const fetcher = useCallback((signal) => getDeckSettings(subjectId, { signal }), [subjectId]);
  const { data, error, initialLoading, reload } = useFetch(fetcher);
  if (initialLoading) return <PageLoader label={t('flashcards.settings.loading')} />;
  if (error && !data) return <ErrorState title={t('flashcards.settings.failed')} error={error} onRetry={reload} />;
  return <SettingsForm subjectId={subjectId} initial={data.settings} defaults={data.defaults} onSaved={onSaved} onClose={onClose} />;
}

/** Deck options: daily limits and SM-2 learning steps / intervals for one subject. */
export function DeckSettingsModal({ open, subjectId, onSaved, onClose }) {
  const t = useT();
  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title={t('flashcards.settings.title')}
      description={t('flashcards.settings.intro')}
    >
      {open && <SettingsLoader subjectId={subjectId} onSaved={onSaved} onClose={onClose} />}
    </Modal>
  );
}
