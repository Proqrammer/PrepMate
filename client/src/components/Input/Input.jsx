import { forwardRef, useId } from 'react';
import { CircleAlert } from 'lucide-react';
import { cx } from '@/utils/cx';
import styles from './Input.module.scss';

/**
 * Labelled text input or textarea (`multiline`) with hint, error and optional counter.
 * `invalid`: marked as wrong without a text here, because the page says it at another place.
 */
export const Input = forwardRef(function Input(
  {
    label,
    hint,
    error,
    invalid = Boolean(error),
    id,
    multiline = false,
    rows = 4,
    showCount = false,
    maxLength,
    value,
    required,
    hideLabel = false,
    endAdornment,
    className,
    inputClassName,
    'aria-describedby': describedByPage,
    ...rest
  },
  ref,
) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const hintId = hint ? `${inputId}-hint` : undefined;
  const errorId = error ? `${inputId}-error` : undefined;
  const describedBy = [errorId, hintId, describedByPage].filter(Boolean).join(' ') || undefined;
  const Element = multiline ? 'textarea' : 'input';

  return (
    <div className={cx(styles.field, className)}>
      {label && (
        <label htmlFor={inputId} className={cx(styles.label, hideLabel && 'visually-hidden')}>
          {label}
          {required && (
            <span className={styles.required} aria-hidden="true">
              *
            </span>
          )}
        </label>
      )}
      <div className={cx(styles.control, invalid && styles.invalid, endAdornment && styles.hasAdornment)}>
        <Element
          ref={ref}
          id={inputId}
          className={cx(styles.input, multiline && styles.textarea, inputClassName)}
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          required={required}
          maxLength={maxLength}
          value={value}
          rows={multiline ? rows : undefined}
          {...rest}
        />
        {endAdornment && <div className={styles.adornment}>{endAdornment}</div>}
      </div>
      {(error || hint || (showCount && maxLength)) && (
        <div className={styles.meta}>
          <div className={styles.messages}>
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
          {showCount && maxLength && (
            <span className={styles.count} aria-hidden="true">
              {String(value ?? '').length}/{maxLength}
            </span>
          )}
        </div>
      )}
    </div>
  );
});
