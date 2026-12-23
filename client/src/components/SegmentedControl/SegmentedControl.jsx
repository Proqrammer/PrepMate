import { useId } from 'react';
import { Glider } from '@/components/Glider/Glider';
import { useViewSwap } from '@/hooks/useViewSwap';
import { cx } from '@/utils/cx';
import { directionOf } from '@/utils/swapView';
import styles from './SegmentedControl.module.scss';

/**
 * Radio group styled as segmented buttons. options: [{ value, label }]
 * `swaps`: name of the `data-swap-area` that shows the choice; it changes with a movement to the same side.
 */
export function SegmentedControl({ legend, hideLegend = false, options, value, onChange, name, className, swaps }) {
  const generatedName = useId();
  const groupName = name ?? generatedName;
  const swap = useViewSwap(swaps, value);
  const choose = (next) => {
    if (swaps) swap(() => onChange(next), directionOf(options.map((option) => option.value), value, next));
    else onChange(next);
  };
  return (
    <fieldset className={cx(styles.fieldset, hideLegend && styles.short, className)}>
      <legend className={hideLegend ? 'visually-hidden' : styles.legend}>{legend}</legend>
      <div className={styles.group}>
        <Glider on="input:checked + label" watch={value} />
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
                onChange={() => choose(option.value)}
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
