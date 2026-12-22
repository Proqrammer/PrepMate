import { useCallback, useId } from 'react';
import { Link } from 'react-router-dom';
import { PenLine, Presentation } from 'lucide-react';
import { PageViewerProvider } from '@/components/PageViewer/PageViewer';
import { usePageViewer } from '@/components/PageViewer/pageViewerContext';
import { useFetch } from '@/hooks/useAsync';
import { listMaterials } from '@/services/materials.service';
import { Trans, useT } from '@/i18n';
import { splitSource } from './recallLogic';
import styles from './Recall.module.scss';

const NO_MATERIALS = [];

/** "week 3.pptx, slide 12"; a button that opens the slide when there is a picture of it. */
function Source({ idea }) {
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

function Ideas({ ideas, answered, ticked, unsure, onTick }) {
  const t = useT();
  const id = useId();
  return (
    <section>
      <h3 id={`${id}-title`} className={styles.blockTitle}>
        <Presentation aria-hidden="true" /> {t('recall.compare.slides')}
      </h3>
      {unsure && <p className={styles.unsure}>{t('recall.compare.unsure')}</p>}
      <p id={`${id}-hint`} className={styles.hint}>
        {answered ? t('recall.compare.tick') : t('recall.compare.cannotTick')}
      </p>
      <div role="group" aria-labelledby={`${id}-title`} aria-describedby={`${id}-hint`}>
        <ul role="list" className={styles.ideas}>
          {ideas.map((idea, index) => (
            <li key={index}>
              <label>
                <input type="checkbox" checked={ticked.includes(index)} disabled={!answered} onChange={() => onTick(index)} />
                <span>{idea.text}</span>
              </label>
              <Source idea={idea} />
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/** The student's words next to the ideas of the slides. */
export function Compare({ question, answer, ticked, onTick }) {
  const t = useT();
  const { subjectId, ideas = [] } = question;
  const fetcher = useCallback((signal) => listMaterials(subjectId, { signal }), [subjectId]);
  const { data: materials } = useFetch(fetcher, { enabled: ideas.some((idea) => idea.material && idea.page) });

  return (
    <PageViewerProvider materials={materials ?? NO_MATERIALS}>
      <div className={styles.columns}>
        <section>
          <h3 className={styles.blockTitle}>
            <PenLine aria-hidden="true" /> {t('recall.compare.yours')}
          </h3>
          {answer ? <p className={styles.mine}>{answer}</p> : <p className={styles.blank}>{t('recall.compare.blank')}</p>}
        </section>
        {ideas.length > 0 ? (
          <Ideas ideas={ideas} answered={Boolean(answer)} ticked={ticked} unsure={question.unsure} onTick={onTick} />
        ) : (
          <section>
            <h3 className={styles.blockTitle}>
              <Presentation aria-hidden="true" /> {t('recall.compare.slides')}
            </h3>
            <p>
              <Trans k="recall.compare.noIdeas" components={{ link: <Link to={`/subjects/${subjectId}?tab=notes`} /> }} />
            </p>
          </section>
        )}
      </div>
    </PageViewerProvider>
  );
}
