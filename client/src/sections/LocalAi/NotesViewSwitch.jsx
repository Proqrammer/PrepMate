import { SegmentedControl } from '@/components/SegmentedControl/SegmentedControl';
import { useT } from '@/i18n';
import { languageLabel } from '@/utils/languages';
import styles from './LocalAi.module.scss';

/** R3-C: "Original / Translated" switch for the notes and the glossary. */
export function NotesViewSwitch({ localAi, hint = true }) {
  const t = useT();
  if (!localAi.hasTranslations) return null;
  return (
    <div className={styles.viewSwitch}>
      <SegmentedControl
        legend={t('localAi.view.legend')}
        name="notes-view"
        value={localAi.view}
        onChange={localAi.setView}
        swaps="notes-text"
        options={[
          { value: 'original', label: t('localAi.view.original') },
          { value: 'translated', label: t('localAi.view.translated', { language: languageLabel(localAi.language) }) },
        ]}
      />
      {hint && localAi.view === 'translated' && (
        <p className={styles.hint}>{t('localAi.view.readOnly')}</p>
      )}
    </div>
  );
}
