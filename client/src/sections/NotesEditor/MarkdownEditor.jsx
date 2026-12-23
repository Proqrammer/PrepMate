import { useId, useState } from 'react';
import { Glider } from '@/components/Glider/Glider';
import { Markdown } from '@/components/Markdown/Markdown';
import { cx } from '@/utils/cx';
import { formatNumber, useT } from '@/i18n';
import styles from './MarkdownEditor.module.scss';

/**
 * Simple, safe Markdown editor: a textarea with a live preview rendered by the app's Markdown
 * component (no raw HTML, no images). Side by side on wide screens, Write / Preview tabs on small ones.
 */
export function MarkdownEditor({ label, value, onChange, maxLength, rows = 12, hint, placeholder, id, autoFocus = false }) {
  const t = useT();
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const [view, setView] = useState('write');
  const near = maxLength && value.length > maxLength * 0.9;

  return (
    <div className={styles.editor}>
      <div className={styles.head}>
        <label htmlFor={inputId} className={styles.label}>
          {label}
        </label>
        <div className={styles.tabs} role="group" aria-label={t('editor.viewLabel', { label })}>
          <Glider on="[aria-pressed='true']" watch={view} />
          {['write', 'preview'].map((mode) => (
            <button
              key={mode}
              type="button"
              className={cx(styles.tab, view === mode && styles.tabActive)}
              aria-pressed={view === mode}
              onClick={() => setView(mode)}
            >
              {mode === 'write' ? t('editor.write') : t('examQuestions.add.preview')}
            </button>
          ))}
        </div>
      </div>
      <div className={cx(styles.panes, view === 'preview' && styles.showPreview)}>
        <textarea
          id={inputId}
          className={styles.textarea}
          value={value}
          rows={rows}
          maxLength={maxLength}
          placeholder={placeholder}
          aria-describedby={`${inputId}-hint`}
          onChange={(event) => onChange(event.target.value)}
          autoFocus={autoFocus}
          spellCheck
        />
        <div className={styles.preview} aria-label={t('editor.previewLabel', { label })} role="region">
          {value.trim() ? <Markdown size="md">{value}</Markdown> : <p className={styles.empty}>{t('editor.nothing')}</p>}
        </div>
      </div>
      <p id={`${inputId}-hint`} className={styles.hint}>
        <span>{hint ?? t('editor.hint')}</span>
        {maxLength && (
          <span className={cx(styles.count, near && styles.countNear)}>
            {formatNumber(value.length)} / {formatNumber(maxLength)}
          </span>
        )}
      </p>
    </div>
  );
}
