import { useState } from 'react';
import { Button } from '@/components/Button/Button';
import { Input } from '@/components/Input/Input';
import { Modal, ModalFooter } from '@/components/Modal/Modal';
import { Select } from '@/components/Select/Select';
import { createFlashcard, updateFlashcard } from '@/services/flashcards.service';
import { getErrorMessage, getFieldErrors } from '@/utils/errors';
import { useT } from '@/i18n';
import styles from './Flashcards.module.scss';

function CardForm({ subjectId, card, initial, topics = [], onSaved, onClose }) {
  const t = useT();
  const [values, setValues] = useState({
    front: card?.front ?? initial?.front ?? '',
    back: card?.back ?? initial?.back ?? '',
    topicId: card?.topic ?? initial?.topicId ?? '',
  });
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
    if (!values.front.trim()) nextErrors.front = t('flashcards.form.frontRequired');
    if (!values.back.trim()) nextErrors.back = t('flashcards.form.backRequired');
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;
    setSaving(true);
    setFormError('');
    try {
      const payload = { front: values.front.trim(), back: values.back.trim(), topicId: values.topicId || null };
      const saved = card ? await updateFlashcard(card.id, payload) : await createFlashcard(subjectId, payload);
      onSaved(saved, Boolean(card));
    } catch (error) {
      const fieldErrors = getFieldErrors(error);
      setErrors(fieldErrors);
      if (!Object.keys(fieldErrors).length) setFormError(getErrorMessage(error));
      setSaving(false);
    }
  };

  const topicOptions = [{ value: '', label: t('flashcards.form.noTopic') }, ...topics.map((topic) => ({ value: topic.id, label: topic.title }))];

  return (
    <form onSubmit={submit} className={styles.form} noValidate>
      <Input
        label={t('flashcards.form.front')}
        multiline
        rows={3}
        value={values.front}
        onChange={set('front')}
        error={errors.front}
        maxLength={4000}
        required
        hint={t('flashcards.form.frontHint')}
        data-autofocus
      />
      <Input
        label={t('flashcards.form.back')}
        multiline
        rows={5}
        value={values.back}
        onChange={set('back')}
        error={errors.back}
        maxLength={8000}
        required
        hint={t('flashcards.form.backHint')}
      />
      {topics.length > 0 && <Select label={t('common.topic')} options={topicOptions} value={values.topicId} onChange={set('topicId')} error={errors.topicId} />}
      {formError && (
        <p className={styles.formError} role="alert">
          {formError}
        </p>
      )}
      <ModalFooter>
        <Button variant="secondary" onClick={onClose} disabled={saving}>
          {t('common.cancel')}
        </Button>
        <Button type="submit" loading={saving}>
          {card ? t('common.saveChanges') : t('flashcards.createCard')}
        </Button>
      </ModalFooter>
    </form>
  );
}

/** Create or edit one of the student's own cards. `card` null = new card; `initial` pre-fills a new card. */
export function CardFormModal({ open, subjectId, card, initial, topics = [], onSaved, onClose }) {
  const t = useT();
  return (
    <Modal open={open} onClose={onClose} title={card ? t('flashcards.editCard') : t('flashcards.newCard')} description={t('flashcards.form.intro')}>
      {open && (
        <CardForm
          key={card?.id ?? initial?.front ?? 'new'}
          subjectId={subjectId}
          card={card}
          initial={initial}
          topics={topics}
          onSaved={onSaved}
          onClose={onClose}
        />
      )}
    </Modal>
  );
}
