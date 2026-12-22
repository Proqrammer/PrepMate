import { ChevronDown, Languages } from 'lucide-react';
import { usePreferences } from '@/hooks/usePreferences';
import { useToast } from '@/hooks/useToast';
import { getErrorMessage } from '@/utils/errors';
import { cx } from '@/utils/cx';
import { UI_LANGUAGES, useLanguage, useT } from '@/i18n';
import styles from './LanguageSelect.module.scss';

/**
 * R3-D: interface language (header, footer, Account). Every language is listed under its own name.
 * `short` shows only the code ("AZ") where space is tight; a native select lies over the visible part.
 */
export function LanguageSelect({ short = false, className }) {
  const t = useT();
  const language = useLanguage();
  const { setLanguage } = usePreferences();
  const toast = useToast();

  const choose = async (event) => {
    try {
      await setLanguage(event.target.value);
    } catch (error) {
      // The language file itself could not be loaded, or the server refused to store the choice.
      toast.error(error?.response || error?.request ? t('app.languageNotSaved', { error: getErrorMessage(error) }) : t('app.languageNotLoaded'));
    }
  };

  const current = UI_LANGUAGES.find(({ code }) => code === language);
  return (
    <span className={cx(styles.wrap, short && styles.short, className)}>
      <Languages className={styles.icon} aria-hidden="true" />
      <span className={styles.value} aria-hidden="true">
        {short ? current.code.toUpperCase() : current.name}
      </span>
      <ChevronDown className={styles.chevron} aria-hidden="true" />
      <select className={styles.select} value={language} onChange={choose} aria-label={t('app.languageSelect')}>
        {UI_LANGUAGES.map(({ code, name, tag }) => (
          <option key={code} value={code} lang={tag}>
            {name}
          </option>
        ))}
      </select>
    </span>
  );
}
