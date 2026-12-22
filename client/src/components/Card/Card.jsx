import { cx } from '@/utils/cx';
import styles from './Card.module.scss';

/** Surface container. padding: none | sm | md | lg */
export function Card({ as: Element = 'div', padding = 'md', interactive = false, tone, className, children, ...rest }) {
  return (
    <Element
      className={cx(styles.card, styles[`pad-${padding}`], interactive && styles.interactive, tone && styles[tone], className)}
      {...rest}
    >
      {children}
    </Element>
  );
}
