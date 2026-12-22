import { useState } from 'react';
import { Modal, ModalFooter } from '@/components/Modal/Modal';
import { Input } from '@/components/Input/Input';
import { Select } from '@/components/Select/Select';
import { Button } from '@/components/Button/Button';
import { Callout } from '@/components/Callout/Callout';
import { createSubject, updateSubject } from '@/services/subjects.service';
import { languageOptions, isSupportedLanguage } from '@/utils/languages';
import { toDateInputValue, todayInputValue } from '@/utils/formatDate';
import { getErrorMessage, getFieldErrors } from '@/utils/errors';
import { collectErrors, validateDescription, validateSubjectName } from '@/utils/validators';
import { useT } from '@/i18n';
import styles from './SubjectFormModal.module.scss';

function initialForm(subject, defaultLanguage) {
  return {
    name: subject?.name ?? '',
    description: subject?.description ?? '',
    examDate: toDateInputValue(subject?.examDate),
    language: subject?.language ?? (isSupportedLanguage(defaultLanguage) ? defaultLanguage : 'en'),
  };
}

function SubjectForm({ subject, defaultLanguage, onClose, onSaved, onPendingChange }) {
  const t = useT();
  const editing = Boolean(subject);
  const [form, setForm] = useState(() => initialForm(subject, defaultLanguage));
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const update = (field) => (event) => {
    setForm((current) => ({ ...current, [field]: event.target.value }));
    if (errors[field]) setErrors((current) => ({ ...current, [field]: '' }));
  };

  const setPending = (value) => {
    setSaving(value);
    onPendingChange(value);
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const nextErrors = collectErrors({
      name: validateSubjectName(form.name),
      description: validateDescription(form.description),
    });
    setErrors(nextErrors);
    setFormError('');
    if (Object.keys(nextErrors).length) return;

    const payload = {
      name: form.name.trim(),
      description: form.description.trim(),
      language: form.language,
    };
    if (form.examDate) payload.examDate = form.examDate;
    else if (editing && subject.examDate) payload.examDate = null;

    setPending(true);
    try {
      const saved = editing ? await updateSubject(subject.id, payload) : await createSubject(payload);
      setPending(false);
      onSaved(saved);
    } catch (error) {
      setPending(false);
      const fieldErrors = getFieldErrors(error);
      if (Object.keys(fieldErrors).length) setErrors(fieldErrors);
      else setFormError(getErrorMessage(error));
    }
  };

  return (
    <form className={styles.form} onSubmit={handleSubmit} noValidate>
      {formError && (
        <Callout tone="danger" role="alert">
          {formError}
        </Callout>
      )}
      <Input
        label={t('subjectForm.name')}
        name="name"
        value={form.name}
        onChange={update('name')}
        error={errors.name}
        placeholder={t('subjectForm.namePlaceholder')}
        maxLength={120}
        required
        data-autofocus
      />
      <div className={styles.row}>
        <Input
          label={t('subjectForm.examDate')}
          type="date"
          name="examDate"
          value={form.examDate}
          onChange={update('examDate')}
          error={errors.examDate}
          min={editing ? undefined : todayInputValue()}
          hint={t('subjectForm.examDateHint')}
        />
        <Select
          label={t('common.languageForHeadings')}
          name="language"
          value={form.language}
          onChange={update('language')}
          options={languageOptions()}
          error={errors.language}
          hint={t('subjectForm.languageHint')}
        />
      </div>
      <Input
        label={t('groups.form.description')}
        name="description"
        multiline
        rows={3}
        value={form.description}
        onChange={update('description')}
        error={errors.description}
        placeholder={t('subjectForm.descriptionPlaceholder')}
        maxLength={1000}
        showCount
      />
      {editing && form.language !== subject.language && subject.lastGeneratedAt && (
        <Callout tone="info">{t('subjectForm.regenerateHint')}</Callout>
      )}
      <ModalFooter>
        <Button variant="secondary" onClick={onClose} disabled={saving}>
          {t('common.cancel')}
        </Button>
        <Button type="submit" loading={saving}>
          {editing ? t('common.saveChanges') : t('subjectForm.create')}
        </Button>
      </ModalFooter>
    </form>
  );
}

/** Create (no `subject`) or edit a subject. */
export function SubjectFormModal({ open, onClose, subject, defaultLanguage, onSaved }) {
  const t = useT();
  const [pending, setPending] = useState(false);
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={subject ? t('subjectForm.editTitle') : t('dashboard.newSubject')}
      description={subject ? undefined : t('subjectForm.intro')}
      dismissible={!pending}
    >
      {open && (
        <SubjectForm
          subject={subject}
          defaultLanguage={defaultLanguage}
          onClose={onClose}
          onSaved={onSaved}
          onPendingChange={setPending}
        />
      )}
    </Modal>
  );
}
