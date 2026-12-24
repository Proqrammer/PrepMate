import { cx } from '@/utils/cx';
import styles from './Checkbox.module.scss';

/**
 * The tick box of the app: a native checkbox, larger and clear in both themes. Put it into its <label>.
 * size: sm (20) | md (22) | lg (26). tone: primary | success (something is done).
 * `alone`: no label around it to touch, so the box itself gets the room for a finger.
 */
export function Checkbox({ size = 'sm', tone = 'primary', alone = false, className, ...rest }) {
  return <input type="checkbox" className={cx(styles.box, styles[size], styles[tone], alone && styles.alone, className)} {...rest} />;
}
