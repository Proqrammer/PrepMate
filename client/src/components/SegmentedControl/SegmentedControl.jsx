import { useId } from 'react';
import { cx } from '@/utils/cx';
import styles from './SegmentedControl.module.scss';

/** Radio group styled as segmented buttons. options: [{ value, label }] */
export function SegmentedControl({ legend, options, value, onChange, name, className }) {
  const generatedName = useId();
  const groupName = name ?? generatedName;
  return (
    <fieldset className={cx(styles.fieldset, className)}>
      <legend className={styles.legend}>{legend}</legend>
      <div className={styles.group}>
        {options.map((option) => {
          const id = `${groupName}-${option.value}`;
          return (
            <div key={option.value} className={styles.item}>
              <input
                type="radio"
                id={id}
                name={groupName}
                value={option.value}
                checked={value === option.value}
                onChange={() => onChange(option.value)}
                className={styles.input}
              />
              <label htmlFor={id} className={styles.label}>
                {option.label}
              </label>
            </div>
          );
        })}
      </div>
    </fieldset>
  );
}
