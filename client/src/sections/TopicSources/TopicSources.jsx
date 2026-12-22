import { useState } from 'react';
import { FileText, Image } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { usePageViewer } from '@/components/PageViewer/pageViewerContext';
import { usePageImage } from '@/hooks/usePageImage';
import { numberRanges } from '@/utils/sources';
import { useT } from '@/i18n';
import styles from './TopicSources.module.scss';

const FIRST = 6;

function Thumbnail({ figure, onOpen }) {
  const t = useT();
  const { url } = usePageImage(figure.material, figure.number);
  return (
    <button type="button" className={styles.thumb} onClick={onOpen} aria-label={t('sources.open', { name: figure.name, number: figure.number })}>
      {url ? <img src={url} alt="" /> : <span className={styles.empty} />}
      <span className={styles.caption}>{t('sources.short', { number: figure.number })}</span>
    </button>
  );
}

/** Slides with pictures or diagrams of this topic. */
export function TopicFigures({ files }) {
  const t = useT();
  const viewer = usePageViewer();
  const [all, setAll] = useState(false);
  const figures = files.flatMap((file) => {
    const withFigure = new Set(viewer.figuresOf(file.material));
    return file.numbers.filter((number) => withFigure.has(number)).map((number) => ({ material: file.material, name: file.name, number }));
  });
  if (!figures.length) return null;
  const shown = all ? figures : figures.slice(0, FIRST);
  return (
    <section className={styles.block} aria-labelledby="topic-figures">
      <h3 id="topic-figures" className={styles.title}>
        <Image aria-hidden="true" /> {t('sources.figures')}
      </h3>
      <ul className={styles.grid} role="list">
        {shown.map((figure) => (
          <li key={`${figure.material}-${figure.number}`}>
            <Thumbnail figure={figure} onOpen={() => viewer.open(figure.material, figure.number)} />
          </li>
        ))}
      </ul>
      {figures.length > FIRST && !all && (
        <Button variant="secondary" size="sm" className={styles.more} onClick={() => setAll(true)}>
          {t('sources.showAll', { count: figures.length })}
        </Button>
      )}
    </section>
  );
}

/** The files a topic was made from. */
export function TopicFiles({ files }) {
  const t = useT();
  if (!files.length) return null;
  return (
    <section className={styles.made} aria-labelledby="topic-files">
      <h3 id="topic-files" className={styles.madeTitle}>
        <FileText aria-hidden="true" /> {t('sources.title')}
      </h3>
      <ul className={styles.files} role="list">
        {files.map((file) => (
          <li key={file.material}>
            <span>{file.name}</span>
            {file.numbers.length > 0 && <span className={styles.numbers}>{t('sources.short', { number: numberRanges(file.numbers) })}</span>}
          </li>
        ))}
      </ul>
    </section>
  );
}
