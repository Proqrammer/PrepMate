import { cx } from '@/utils/cx';
import { useT } from '@/i18n';
import styles from './Skeleton.module.scss';

/** One grey piece that keeps the place of a line, a picture or a button. */
export function Bone({ width, height, round = false, className }) {
  return <span className={cx(styles.bone, round && styles.round, className)} style={{ width, height }} />;
}

/**
 * The shape of what is loading, so that nothing jumps when it arrives. Give it the frame of the real thing
 * (`className`) and <Bone>s inside. `label` is what a screen reader hears.
 */
export function Skeleton({ label, className, children }) {
  const t = useT();
  return (
    <div className={cx(styles.skeleton, className)} role="status" data-page-loader="">
      <span className="visually-hidden">{label ?? t('common.loading')}</span>
      {children}
    </div>
  );
}
