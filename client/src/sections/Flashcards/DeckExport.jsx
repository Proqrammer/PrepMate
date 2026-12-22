import { useState } from 'react';
import { Download } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { useToast } from '@/hooks/useToast';
import { downloadFlashcards } from '@/services/flashcards.service';
import { getErrorMessage } from '@/utils/errors';
import { useT } from '@/i18n';
import styles from './Flashcards.module.scss';

/** Takes all cards of the subject along: a file for Anki or a table. */
export function DeckExport({ subjectId, disabled }) {
  const t = useT();
  const toast = useToast();
  const [exporting, setExporting] = useState(null);

  const exportAs = async (format) => {
    setExporting(format);
    try {
      const filename = await downloadFlashcards(subjectId, format);
      toast.success(t('flashcards.downloaded', { name: filename }));
    } catch (error) {
      toast.error(getErrorMessage(error, t('flashcards.exportFailed')));
    } finally {
      setExporting(null);
    }
  };

  const button = (format, label, title) => (
    <Button
      variant="ghost"
      size="sm"
      icon={Download}
      onClick={() => exportAs(format)}
      loading={exporting === format}
      disabled={disabled || Boolean(exporting)}
      title={title}
    >
      {label}
    </Button>
  );

  return (
    <div className={styles.export} role="group" aria-label={t('flashcards.export')}>
      <span className={styles.exportLabel}>{t('flashcards.export')}</span>
      {button('anki', t('flashcards.anki'), t('flashcards.ankiHint'))}
      {button('csv', t('flashcards.csv'))}
    </div>
  );
}
