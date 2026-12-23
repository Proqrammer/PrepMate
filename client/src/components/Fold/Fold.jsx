import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { cx } from '@/utils/cx';
import styles from './Fold.module.scss';

/** A closed row with what is needed now and then. The content is made when it is opened for the first time. */
export function Fold({ title, hint, icon: Icon, defaultOpen = false, plain = false, className, children }) {
  const [made, setMade] = useState(defaultOpen);
  return (
    <details className={cx(styles.fold, plain && styles.plain, className)} open={defaultOpen} onToggle={(event) => event.currentTarget.open && setMade(true)}>
      <summary className={styles.summary}>
        {Icon && <Icon className={styles.icon} aria-hidden="true" />}
        <h3 className={styles.title}>{title}</h3>
        {hint && <span className={styles.hint}>{hint}</span>}
        <ChevronDown className={styles.arrow} aria-hidden="true" />
      </summary>
      <div className={styles.body}>{made && children}</div>
    </details>
  );
}
