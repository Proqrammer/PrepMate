import { useCallback } from 'react';
import { ChevronDown, PenLine } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { PageViewerProvider } from '@/components/PageViewer/PageViewer';
import { useFetch } from '@/hooks/useAsync';
import { listMaterials } from '@/services/materials.service';
import { IdeaSource } from '@/sections/Recall/IdeaSource';
import { boxOf } from '@/sections/Recall/recallLogic';
import sheet from '@/sections/Recall/Recall.module.scss';
import { cx } from '@/utils/cx';
import { useT } from '@/i18n';
import styles from './LastDay.module.scss';

const NO_MATERIALS = [];

/** Questions that are not known yet. Opening one shows what the slides say, so the answer can be checked at once. */
export function OpenQuestions({ subjectId, questions }) {
  const t = useT();
  const fetcher = useCallback((signal) => listMaterials(subjectId, { signal }), [subjectId]);
  const { data: materials } = useFetch(fetcher);

  return (
    <PageViewerProvider materials={materials ?? NO_MATERIALS}>
      <section aria-labelledby="last-day-open">
        <h2 id="last-day-open" className={styles.heading}>
          {t('lastDay.open', { count: questions.length })}
        </h2>
        <p className={styles.soft}>{t('lastDay.openText')}</p>
        <ul role="list" className={styles.questions}>
          {questions.map((question) => (
            <li key={question.id}>
              <details>
                <summary>
                  <span className={styles.question}>{question.text}</span>
                  <span className={styles.state}>
                    <span className={cx(sheet.sample, sheet[boxOf(question.state)], question.state === 'part' && sheet.part)} aria-hidden="true" />
                    {t(`courses.states.${question.state}`)}
                  </span>
                  <ChevronDown className={styles.arrow} aria-hidden="true" />
                </summary>
                <div className={styles.ideas}>
                  {question.parts?.length > 0 && (
                    <ul className={styles.parts}>
                      {question.parts.map((part, index) => (
                        <li key={index}>{part}</li>
                      ))}
                    </ul>
                  )}
                  {question.unsure && <p className={styles.soft}>{t('recall.compare.unsure')}</p>}
                  {question.ideas?.length > 0 ? (
                    <ul>
                      {question.ideas.map((idea, index) => (
                        <li key={index}>
                          {idea.text} <IdeaSource idea={idea} />
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className={styles.soft}>{t('lastDay.noIdeas')}</p>
                  )}
                  <Button to={`/subjects/${subjectId}/questions/${question.id}?from=last-day`} variant="secondary" size="sm" icon={PenLine}>
                    {t('lastDay.answer')}
                  </Button>
                </div>
              </details>
            </li>
          ))}
        </ul>
      </section>
    </PageViewerProvider>
  );
}
