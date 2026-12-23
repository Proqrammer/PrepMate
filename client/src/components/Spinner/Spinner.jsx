import { cx } from '@/utils/cx';
import { t } from '@/i18n';
import styles from './Spinner.module.scss';

/** Loading indicator. `label` is announced to screen readers (and shown when `showLabel`). */
export function Spinner({ size = 'md', label = t('common.loading'), showLabel = false, className }) {
  return (
    <div className={cx(styles.wrapper, className)} role="status" aria-live="polite">
      <span className={cx(styles.spinner, styles[size])} aria-hidden="true" />
      <span className={showLabel ? styles.label : 'visually-hidden'}>{label}</span>
    </div>
  );
}

/** Centered spinner filling the page or a section while content loads. */
export function PageLoader({ label = t('common.loading'), fullScreen = false }) {
  return (
    <div className={cx(styles.page, fullScreen && styles.fullScreen)} data-page-loader="">
      <Spinner size="lg" label={label} showLabel />
    </div>
  );
}
