import { usePageViewer } from '@/components/PageViewer/pageViewerContext';
import { useT } from '@/i18n';
import { splitSource } from './recallLogic';
import styles from './Recall.module.scss';

/** "week 3.pptx, slide 12"; a button that opens the slide when there is a picture of it. */
export function IdeaSource({ idea }) {
  const t = useT();
  const viewer = usePageViewer();
  if (!idea.source) return null;
  const parts = splitSource(idea.source); // the server writes "slide" in English
  const label = parts ? t('recall.source', parts) : idea.source;
  if (!idea.material || !idea.page || !viewer.hasImage(idea.material, idea.page)) return <span className={styles.source}>{label}</span>;
  return (
    <button type="button" className={styles.source} onClick={() => viewer.open(idea.material, idea.page)}>
      {label}
    </button>
  );
}
