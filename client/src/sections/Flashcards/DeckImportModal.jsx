import { useMemo, useRef, useState } from 'react';
import { Upload } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { Input } from '@/components/Input/Input';
import { Modal, ModalFooter } from '@/components/Modal/Modal';
import { Select } from '@/components/Select/Select';
import { importFlashcards } from '@/services/flashcards.service';
import { getErrorMessage } from '@/utils/errors';
import { formatNumber, useT } from '@/i18n';
import { parseFlashcardImport } from './parseImport';
import styles from './Flashcards.module.scss';

function ImportForm({ subjectId, topics, onImported, onClose }) {
  const t = useT();
  const fileRef = useRef(null);
  const [raw, setRaw] = useState('');
  const [topicId, setTopicId] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const parsed = useMemo(() => parseFlashcardImport(raw), [raw]);
  const topicOptions = [{ value: '', label: t('flashcards.form.noTopic') }, ...topics.map((topic) => ({ value: topic.id, label: topic.title }))];

  const handleFile = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      setRaw(text);
      setError('');
    } catch {
      setError(t('flashcards.import.readFailed'));
    }
  };

  const submit = async (event) => {
    event.preventDefault();
    if (!parsed.cards.length) {
      setError(t('flashcards.import.noneFound'));
      return;
    }
    setSaving(true);
    setError('');
    try {
      const res = await importFlashcards(subjectId, { cards: parsed.cards, topicId: topicId || null });
      onImported(res.count);
    } catch (err) {
      setError(getErrorMessage(err));
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className={styles.form} noValidate>
      <div className={styles.importFileRow}>
        <input
          ref={fileRef}
          type="file"
          accept=".txt,.tsv,.csv,text/plain,text/csv"
          className="visually-hidden"
          onChange={handleFile}
        />
        <Button type="button" variant="secondary" size="sm" icon={Upload} onClick={() => fileRef.current?.click()} disabled={saving}>
          {t('flashcards.import.chooseFile')}
        </Button>
        <span className={styles.importHint}>{t('flashcards.import.formats')}</span>
      </div>

      <Input
        label={t('flashcards.import.textLabel')}
        placeholder={t('flashcards.import.placeholder')}
        multiline
        rows={7}
        value={raw}
        onChange={(event) => {
          setRaw(event.target.value);
          if (error) setError('');
        }}
        error={error}
        data-autofocus
      />

      {parsed.cards.length > 0 && (
        <div className={styles.importPreview} role="status">
          <p className={styles.importCount}>
            {t('flashcards.import.ready', { count: parsed.cards.length, formatted: formatNumber(parsed.cards.length) })}
            {parsed.truncated ? ` ${t('flashcards.import.capped')}` : ''}
          </p>
          <ul className={styles.importSample} role="list">
            {parsed.cards.slice(0, 3).map((card, index) => (
              <li key={index}>
                <strong>{card.front}</strong>
                <span>{card.back}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {topics.length > 0 && <Select label={t('common.topic')} options={topicOptions} value={topicId} onChange={(event) => setTopicId(event.target.value)} />}

      <ModalFooter>
        <Button variant="secondary" onClick={onClose} disabled={saving}>
          {t('common.cancel')}
        </Button>
        <Button type="submit" loading={saving} disabled={!parsed.cards.length}>
          {t('flashcards.import.submit', { count: parsed.cards.length, formatted: formatNumber(parsed.cards.length) })}
        </Button>
      </ModalFooter>
    </form>
  );
}

/** Bulk-import custom flashcards from Anki (.txt), CSV, or pasted Front :: Back lines. */
export function DeckImportModal({ open, subjectId, topics, onImported, onClose }) {
  const t = useT();
  return (
    <Modal open={open} onClose={onClose} title={t('flashcards.import.title')} description={t('flashcards.import.intro')} size="lg">
      {open && <ImportForm subjectId={subjectId} topics={topics} onImported={onImported} onClose={onClose} />}
    </Modal>
  );
}
