import { useId } from 'react';
import { cx } from '@/utils/cx';
import { useT } from '@/i18n';
import styles from './ProgressBar.module.scss';

/** Accessible progress bar. `value` null renders an indeterminate bar. tone: primary | accent | success | danger */
export function ProgressBar({ value, max = 100, label, valueText, showValue = false, tone = 'primary', size = 'md', className }) {
  const t = useT();
  const labelId = useId();
  const indeterminate = value === null || value === undefined;
  const percent = indeterminate ? 0 : Math.min(100, Math.max(0, (value / max) * 100));

  return (
    <div className={cx(styles.wrapper, className)}>
      {(label || showValue) && (
        <div className={styles.header}>
          {label && (
            <span id={labelId} className={styles.label}>
              {label}
            </span>
          )}
          {showValue && !indeterminate && <span className={styles.value}>{Math.round(percent)}%</span>}
        </div>
      )}
      <div
        className={cx(styles.track, styles[size])}
        role="progressbar"
        aria-labelledby={label ? labelId : undefined}
        aria-label={label ? undefined : t('common.progress')}
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuenow={indeterminate ? undefined : Math.round(value)}
        aria-valuetext={valueText}
      >
        <div
          className={cx(styles.fill, styles[tone], indeterminate && styles.indeterminate)}
          style={indeterminate ? undefined : { transform: `translateX(${percent - 100}%)` }}
        />
      </div>
    </div>
  );
}
