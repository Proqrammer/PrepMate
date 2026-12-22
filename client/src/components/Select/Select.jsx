import { forwardRef, useId } from 'react';
import { ChevronDown, CircleAlert } from 'lucide-react';
import { cx } from '@/utils/cx';
import styles from './Select.module.scss';

/** Labelled native select. `options`: [{ value, label }]. */
export const Select = forwardRef(function Select(
  { label, hint, error, id, options, placeholder, hideLabel = false, size = 'md', className, ...rest },
  ref,
) {
  const generatedId = useId();
  const selectId = id ?? generatedId;
  const hintId = hint ? `${selectId}-hint` : undefined;
  const errorId = error ? `${selectId}-error` : undefined;

  return (
    <div className={cx(styles.field, className)}>
      {label && (
        <label htmlFor={selectId} className={cx(styles.label, hideLabel && 'visually-hidden')}>
          {label}
        </label>
      )}
      <div className={cx(styles.control, styles[size], error && styles.invalid)}>
        <select
          ref={ref}
          id={selectId}
          className={styles.select}
          aria-invalid={error ? true : undefined}
          aria-describedby={[errorId, hintId].filter(Boolean).join(' ') || undefined}
          {...rest}
        >
          {placeholder && <option value="">{placeholder}</option>}
          {options.map((option) => (
            <option key={option.value} value={option.value} disabled={option.disabled}>
              {option.label}
            </option>
          ))}
        </select>
        <ChevronDown className={styles.chevron} aria-hidden="true" />
      </div>
      {error && (
        <p id={errorId} className={styles.error}>
          <CircleAlert aria-hidden="true" />
          {error}
        </p>
      )}
      {hint && (
        <p id={hintId} className={styles.hint}>
          {hint}
        </p>
      )}
    </div>
  );
});
