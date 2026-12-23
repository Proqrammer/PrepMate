import { useState } from 'react';
import { NotebookPen, Pencil, Plus, Save, X } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { Callout } from '@/components/Callout/Callout';
import { Markdown } from '@/components/Markdown/Markdown';
import { useToast } from '@/hooks/useToast';
import { getErrorMessage } from '@/utils/errors';
import { formatDateTime } from '@/utils/formatDate';
import { MarkdownEditor } from './MarkdownEditor';
import { useT } from '@/i18n';
import styles from './PersonalNote.module.scss';

const NOTE_MAX = 20000;

/** "My notes" for one topic: the student's own Markdown, never touched by regeneration. */
export function PersonalNote({ topic, note, onSave }) {
  const t = useT();
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const body = note?.body ?? '';

  const [prevTopicId, setPrevTopicId] = useState(topic.id);
  if (prevTopicId !== topic.id) {
    setPrevTopicId(topic.id);
    setEditing(false);
    setDraft('');
    setError('');
  }

  const start = () => {
    setDraft(body);
    setError('');
    setEditing(true);
  };

  const save = async () => {
    setSaving(true);
    setError('');
    try {
      await onSave(topic.id, draft);
      setEditing(false);
      toast.success(draft.trim() ? t('notesEditor.note.saved') : t('notesEditor.note.removed'));
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className={styles.note} aria-labelledby={`my-notes-${topic.id}`}>
      <div className={styles.head}>
        <h3 id={`my-notes-${topic.id}`} className={styles.title}>
          <NotebookPen aria-hidden="true" /> {t('notesEditor.note.title')}
        </h3>
        {!editing && (
          <Button variant="secondary" size="sm" icon={body ? Pencil : Plus} onClick={start}>
            {body ? t('notesEditor.note.edit') : t('notesEditor.note.add')}
          </Button>
        )}
      </div>

      {editing ? (
        <div className={styles.editor}>
          <MarkdownEditor
            label={t('notesEditor.note.label')}
            value={draft}
            onChange={setDraft}
            maxLength={NOTE_MAX}
            rows={8}
            placeholder={t('notesEditor.note.placeholder')}
            autoFocus
          />
          {error && (
            <Callout tone="danger" role="alert">
              {error}
            </Callout>
          )}
          <div className={styles.actions}>
            <Button variant="ghost" icon={X} onClick={() => setEditing(false)} disabled={saving}>
              {t('common.cancel')}
            </Button>
            <Button icon={Save} onClick={save} loading={saving} disabled={draft === body}>
              {t('notesEditor.note.save')}
            </Button>
          </div>
        </div>
      ) : body ? (
        <>
          <Markdown size="md">{body}</Markdown>
          {note?.updatedAt && <p className={styles.meta}>{t('notesEditor.note.lastEdited', { date: formatDateTime(note.updatedAt) })}</p>}
        </>
      ) : (
        <p className={styles.empty}>{t('notesEditor.note.empty')}</p>
      )}
    </section>
  );
}
