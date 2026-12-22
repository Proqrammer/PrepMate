import { cx } from '@/utils/cx';
import { useT } from '@/i18n';
import styles from './ExamFrame.module.scss';

/** All questions as numbered boxes. items: [{ label, tone }] with tone success | warning | danger | saved | null. */
export function QuestionMap({ items, current, onSelect, disabled = false }) {
  const t = useT();
  return (
    <nav aria-label={t('header.questions')}>
      <ol className={styles.map} role="list">
        {items.map(({ label, tone }, index) => (
          <li key={index}>
            <button
              type="button"
              className={cx(styles.box, tone && styles[`box-${tone}`], index === current && styles.boxCurrent)}
              onClick={() => onSelect(index)}
              aria-current={index === current ? 'step' : undefined}
              aria-label={label}
              disabled={disabled}
            >
              {index + 1}
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}
