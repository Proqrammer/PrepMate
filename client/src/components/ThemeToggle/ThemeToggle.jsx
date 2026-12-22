import { useId } from 'react';
import { Monitor, Moon, Sun } from 'lucide-react';
import { usePreferences } from '@/hooks/usePreferences';
import { useToast } from '@/hooks/useToast';
import { getErrorMessage } from '@/utils/errors';
import { cx } from '@/utils/cx';
import { t, useT } from '@/i18n';
import styles from './ThemeToggle.module.scss';

const OPTIONS = [
  { value: 'system', get label() { return t('theme.system'); }, icon: Monitor },
  { value: 'light', get label() { return t('theme.light'); }, icon: Sun },
  { value: 'dark', get label() { return t('theme.dark'); }, icon: Moon },
];

/**
 * Theme switch (W2-B #12a): System / Light / Dark radio group. `compact` shows icons only (footer);
 * the full version shows labels (Account → Appearance).
 */
export function ThemeToggle({ compact = false, className }) {
  const t = useT();
  const { theme, setTheme } = usePreferences();
  const toast = useToast();
  const name = useId();

  const choose = (value) => {
    setTheme(value).catch((error) => toast.error(t('theme.notSaved', { error: getErrorMessage(error) })));
  };

  return (
    <fieldset className={cx(styles.toggle, compact && styles.compact, className)}>
      <legend className={compact ? 'visually-hidden' : styles.legend}>{t('theme.title')}</legend>
      <div className={styles.group}>
        {OPTIONS.map(({ value, label, icon: Icon }) => {
          const id = `${name}-${value}`;
          return (
            <div key={value} className={styles.item}>
              <input
                type="radio"
                id={id}
                name={name}
                value={value}
                checked={theme === value}
                onChange={() => choose(value)}
                className={styles.input}
              />
              <label htmlFor={id} className={styles.label} title={compact ? t('theme.optionLabel', { name: label }) : undefined}>
                <Icon aria-hidden="true" />
                <span className={compact ? 'visually-hidden' : undefined}>{label}</span>
              </label>
            </div>
          );
        })}
      </div>
    </fieldset>
  );
}
