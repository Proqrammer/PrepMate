import { Link } from 'react-router-dom';
import { FileText } from 'lucide-react';
import { KIND_LABELS, notesLink } from './examQuestionUtils';
import { useT } from '@/i18n';
import styles from './ExamQuestions.module.scss';

/** Key terms, ordered answer points with their sources, and links to the matched notes. */
export function AnswerOutline({ subjectId, question }) {
  const t = useT();
  const { keyTerms = [], points = [], sources = [] } = question.outline ?? {};
  // Without a real match the passages are only leads, not an answer.
  const leadsOnly = question.matchStrength === 'none';
  if (!keyTerms.length && !points.length) {
    return <p className={styles.muted}>{t('examQuestions.outline.empty')}</p>;
  }
  return (
    <div className={styles.outline}>
      {keyTerms.length > 0 && (
        <section aria-label={t('common.keyTerms')}>
          <h5 className={styles.outlineTitle}>
            {t('common.keyTerms')}
          </h5>
          <dl className={styles.terms}>
            {keyTerms.map(({ term, definition }) => (
              <div key={term} className={styles.term}>
                <dt>{term}</dt>
                <dd>{definition}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}
      {points.length > 0 && (
        <section aria-label={leadsOnly ? t('examQuestions.outline.closest') : t('examQuestions.outline.points')}>
          <h5 className={styles.outlineTitle}>
            {leadsOnly ? t('examQuestions.outline.closestTitle') : t('examQuestions.outline.pointsTitle')}
          </h5>
          <ol className={styles.points}>
            {points.map((point, index) => (
              <li key={`${index}-${point.text}`} className={styles.point}>
                <p>{point.text}</p>
                <p className={styles.pointSource}>
                  <strong>{KIND_LABELS[point.kind] ?? point.kind}</strong>
                  {point.source && (
                    <span>
                      <FileText aria-hidden="true" /> {point.source}
                    </span>
                  )}
                </p>
              </li>
            ))}
          </ol>
        </section>
      )}
      {sources.length > 0 && (
        <p className={styles.readMore}>
          <span className={styles.readMoreLabel}>{t('examQuestions.outline.readMore')}</span>{' '}
          {sources.map((source, index) => (
            <span key={`${source.material}-${source.topic}-${index}`}>
              {index > 0 && ' · '}
              {source.topic ? <Link to={notesLink(subjectId, source.topic)}>{source.topicTitle || t('subject.tabs.notes')}</Link> : null}
              {source.material && (
                <span className={styles.muted}>
                  {source.topic ? ' — ' : ''}
                  {source.material}
                  {source.slides ? `, ${t(/[,–]/.test(source.slides) ? 'examQuestions.outline.slides' : 'examQuestions.outline.slide', { numbers: source.slides })}` : ''}
                </span>
              )}
            </span>
          ))}
        </p>
      )}
    </div>
  );
}
