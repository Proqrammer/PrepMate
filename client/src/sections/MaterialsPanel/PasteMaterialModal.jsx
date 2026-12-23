import { useState } from 'react';
import { Button } from '@/components/Button/Button';
import { Input } from '@/components/Input/Input';
import { Modal, ModalFooter } from '@/components/Modal/Modal';
import { uploadMaterials } from '@/services/materials.service';
import { getErrorMessage } from '@/utils/errors';
import { useT } from '@/i18n';
import styles from './MaterialsPanel.module.scss';

const MIN_CHARS = 20;

const safeFileName = (title, fallback) => {
  const cleaned = String(title ?? '')
    .trim()
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .slice(0, 80);
  const stem = cleaned || fallback;
  return /\.(txt|md)$/i.test(stem) ? stem : `${stem}.txt`;
};

function PasteForm({ subjectId, onUploaded, onClose }) {
  const t = useT();
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    const trimmed = body.trim();
    if (trimmed.length < MIN_CHARS) {
      setError(t('materials.paste.tooShort', { min: MIN_CHARS }));
      return;
    }
    setSaving(true);
    setError('');
    try {
      const name = safeFileName(title, t('materials.paste.defaultTitle'));
      const file = new File([trimmed], name, { type: 'text/plain' });
      const created = await uploadMaterials(subjectId, [file]);
      onUploaded(created);
      onClose();
    } catch (err) {
      setError(getErrorMessage(err, t('materials.uploadFailedRetry')));
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className={styles.pasteForm} noValidate>
      <Input
        label={t('materials.paste.titleLabel')}
        placeholder={t('materials.paste.titlePlaceholder')}
        value={title}
        onChange={(event) => setTitle(event.target.value)}
        maxLength={80}
        data-autofocus
      />
      <Input
        label={t('materials.paste.bodyLabel')}
        placeholder={t('materials.paste.bodyPlaceholder')}
        multiline
        rows={8}
        value={body}
        onChange={(event) => {
          setBody(event.target.value);
          if (error) setError('');
        }}
        error={error}
        required
      />
      <ModalFooter>
        <Button variant="secondary" onClick={onClose} disabled={saving}>
          {t('common.cancel')}
        </Button>
        <Button type="submit" loading={saving}>
          {t('materials.paste.submit')}
        </Button>
      </ModalFooter>
    </form>
  );
}

/** Paste raw lecture notes, a syllabus or article text directly as a course material (.txt). */
export function PasteMaterialModal({ open, subjectId, onUploaded, onClose }) {
  const t = useT();
  return (
    <Modal open={open} onClose={onClose} title={t('materials.paste.heading')} description={t('materials.paste.intro')} size="lg">
      {open && <PasteForm subjectId={subjectId} onUploaded={onUploaded} onClose={onClose} />}
    </Modal>
  );
}
