import { useState } from 'react';
import { History, Trash2 } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { Markdown } from '@/components/Markdown/Markdown';
import { useToast } from '@/hooks/useToast';
import { getErrorMessage } from '@/utils/errors';
import { useT } from '@/i18n';
import styles from './OrphanNotes.module.scss';

/** Personal notes whose topic no longer exists after a regeneration (nothing is lost silently). */
export function OrphanNotes({ notes, onDelete }) {
  const t = useT();
  const toast = useToast();
  const [pending, setPending] = useState(null);

  const remove = async (note) => {
    setPending(note.id);
    try {
      await onDelete(note.id);
      toast.success(t('notesEditor.orphans.deleted'));
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setPending(null);
    }
  };

  return (
    <details className={styles.orphans}>
      <summary>
        <History aria-hidden="true" /> {t('notesEditor.orphans.title', { count: notes.length })}
      </summary>
      <p className={styles.hint}>{t('notesEditor.orphans.text')}</p>
      <ul role="list" className={styles.list}>
        {notes.map((note) => (
          <li key={note.id} className={styles.item}>
            <p className={styles.title}>{note.topicTitle || t('notesEditor.orphans.untitled')}</p>
            {note.body && <Markdown size="sm">{note.body}</Markdown>}
            {note.highlights?.length > 0 && (
              <ul className={styles.quotes}>
                {note.highlights.map((h) => (
                  <li key={h.id}>“{h.exact}”</li>
                ))}
              </ul>
            )}
            <Button variant="dangerGhost" size="sm" icon={Trash2} loading={pending === note.id} onClick={() => remove(note)}>
              {t('notesEditor.orphans.delete')}
            </Button>
          </li>
        ))}
      </ul>
    </details>
  );
}
