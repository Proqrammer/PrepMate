import { usePageViewer } from '@/components/PageViewer/pageViewerContext';
import { useT } from '@/i18n';
import styles from './SourceMark.module.scss';

/** Small mark with the slide or page number of a statement; opens the slide when there is a picture. */
export function SourceMark({ source }) {
  const t = useT();
  const viewer = usePageViewer();
  if (!source?.number) return null;
  const label = t('sources.pageOf', { name: source.name, number: source.number });
  if (!viewer.hasImage(source.material, source.number)) {
    return <span className={styles.mark} role="img" aria-label={label} data-tip={label} data-number={source.number} />;
  }
  return (
    <button
      type="button"
      className={styles.mark}
      aria-label={label}
      data-tip={label}
      data-number={source.number}
      onClick={() => viewer.open(source.material, source.number)}
    />
  );
}
