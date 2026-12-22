import { useMemo } from 'react';
import { Markdown } from '@/components/Markdown/Markdown';
import { rehypeHighlights } from '@/utils/textQuote';
import { formatDate, formatLongDate } from '@/utils/formatDate';
import { useT } from '@/i18n';
import styles from './PrintDocument.module.scss';

const LETTERS = 'ABCDEFGHIJ';

function Explanation({ markdown, highlights }) {
  const plugins = useMemo(
    () => (highlights?.length ? [[rehypeHighlights, { highlights }]] : undefined),
    [highlights],
  );
  return (
    <Markdown size="md" rehypePlugins={plugins} className={styles.explanation}>
      {markdown}
    </Markdown>
  );
}

function Questions({ questions, answers }) {
  const t = useT();
  return (
    <section className={styles.block}>
      <h3 className={styles.blockTitle}>{t('print.parts.questions')}</h3>
      <ol className={styles.questions}>
        {questions.map((q) => (
          <li key={q.id} className={styles.question}>
            <p className={styles.prompt}>{q.prompt}</p>
            {q.type === 'mcq' && (
              <ol className={styles.options} type="A">
                {q.options.map((option, i) => (
                  <li key={`${i}-${option}`}>{option}</li>
                ))}
              </ol>
            )}
            {answers && (
              <p className={styles.answer}>
                <strong>{t('print.doc.answer')} </strong>
                {q.type === 'mcq' && Number.isInteger(q.correctOptionIndex)
                  ? `${LETTERS[q.correctOptionIndex]}) ${q.options[q.correctOptionIndex]}`
                  : q.modelAnswer}
              </p>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}

/** The printable notes document (feature #9a). Pure rendering from already loaded data. */
export function PrintDocument({ subject, topics, allTopics, notes = [], questions = [], examQuestions = [], options }) {
  const t = useT();
  const noteByTopic = useMemo(() => new Map(notes.filter((n) => n.topic).map((n) => [n.topic, n])), [notes]);
  const questionsByTopic = useMemo(() => {
    const map = new Map();
    for (const q of questions) {
      if (!map.has(q.topic)) map.set(q.topic, []);
      map.get(q.topic).push(q);
    }
    return map;
  }, [questions]);
  const glossary = useMemo(() => {
    const terms = new Map();
    for (const topic of topics) {
      for (const t of topic.keyTerms ?? []) {
        const key = t.term.trim().toLowerCase();
        if (key && !terms.has(key)) terms.set(key, t);
      }
    }
    return [...terms.values()].sort((a, b) => a.term.localeCompare(b.term));
  }, [topics]);
  const numberOf = (topic) => allTopics.findIndex((t) => t.id === topic.id) + 1;

  return (
    <article className={styles.document}>
      <header className={styles.cover}>
        <p className={styles.kicker}>{t('print.doc.studyNotes')}</p>
        <h1 className={styles.title}>{subject.name}</h1>
        <p className={styles.meta}>
          {[subject.examDate && t('print.doc.exam', { date: formatLongDate(subject.examDate) }), t('print.doc.printed', { date: formatDate(new Date()) }), t('units.topics', { count: topics.length })].filter(Boolean).join(' · ')}
        </p>
        {topics.length > 1 && (
          <nav aria-label={t('print.doc.contents')} className={styles.contents}>
            <h2 className={styles.contentsTitle}>{t('print.doc.contents')}</h2>
            <ol>
              {topics.map((topic) => (
                <li key={topic.id} value={numberOf(topic)}>
                  {topic.title}
                </li>
              ))}
            </ol>
          </nav>
        )}
      </header>

      {topics.map((topic) => {
        const note = options.personal ? noteByTopic.get(topic.id) : null;
        const topicQuestions = options.questions ? questionsByTopic.get(topic.id) ?? [] : [];
        return (
          <section key={topic.id} className={styles.topic} aria-labelledby={`print-topic-${topic.id}`}>
            <p className={styles.topicNumber}>{t('topicNotes.topicNumber', { number: numberOf(topic) })}</p>
            <h2 id={`print-topic-${topic.id}`} className={styles.topicTitle}>
              {topic.title}
            </h2>
            {topic.summary && <p className={styles.summary}>{topic.summary}</p>}
            {(topic.isSupplementary || topic.missingInfo) && (
              <p className={styles.warning}>
                <strong>{t('print.doc.note')} </strong>
                {topic.isSupplementary && `${t('print.doc.supplementary')} `}
                {topic.missingInfo}
              </p>
            )}
            {topic.explanation && <Explanation markdown={topic.explanation} highlights={note?.highlights} />}

            {topic.keyPoints?.length > 0 && (
              <section className={styles.block}>
                <h3 className={styles.blockTitle}>{t('common.keyPoints')}</h3>
                <ul className={styles.points}>
                  {topic.keyPoints.map((point, i) => (
                    <li key={`${i}-${point}`}>{point}</li>
                  ))}
                </ul>
              </section>
            )}
            {topic.examples?.length > 0 && (
              <section className={styles.block}>
                <h3 className={styles.blockTitle}>{t('common.examples')}</h3>
                {topic.examples.map((example, i) => (
                  <Markdown key={`${i}-${example}`} size="sm" className={styles.example}>
                    {example}
                  </Markdown>
                ))}
              </section>
            )}
            {topic.keyTerms?.length > 0 && (
              <section className={styles.block}>
                <h3 className={styles.blockTitle}>{t('common.keyTerms')}</h3>
                <dl className={styles.terms}>
                  {topic.keyTerms.map(({ term, definition }, i) => (
                    <div key={`${i}-${term}`}>
                      <dt>{term}</dt>
                      <dd>{definition}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            )}
            {note?.body?.trim() && (
              <section className={styles.myNotes}>
                <h3 className={styles.blockTitle}>{t('notesEditor.note.title')}</h3>
                <Markdown size="sm">{note.body}</Markdown>
              </section>
            )}
            {topicQuestions.length > 0 && <Questions questions={topicQuestions} answers={options.answers} />}
          </section>
        );
      })}

      {options.glossary && glossary.length > 0 && (
        <section className={styles.appendix} aria-labelledby="print-glossary">
          <h2 id="print-glossary" className={styles.topicTitle}>
            {t('print.parts.glossary')}
          </h2>
          <dl className={styles.glossary}>
            {glossary.map(({ term, definition }) => (
              <div key={term}>
                <dt>{term}</dt>
                <dd>{definition}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      {options.examQuestions && examQuestions.length > 0 && (
        <section className={styles.appendix} aria-labelledby="print-exam">
          <h2 id="print-exam" className={styles.topicTitle}>
            {t('print.doc.examOutlines')}
          </h2>
          <ol className={styles.examList}>
            {examQuestions.map((q) => (
              <li key={q.id} className={styles.examQuestion}>
                <p className={styles.prompt}>{q.text}</p>
                {q.parts?.length > 0 && (
                  <ul>
                    {q.parts.map((part) => (
                      <li key={part}>{part}</li>
                    ))}
                  </ul>
                )}
                {q.outline?.keyTerms?.length > 0 && (
                  <dl className={styles.terms}>
                    {q.outline.keyTerms.map((t) => (
                      <div key={t.term}>
                        <dt>{t.term}</dt>
                        <dd>{t.definition}</dd>
                      </div>
                    ))}
                  </dl>
                )}
                {q.outline?.points?.length > 0 ? (
                  <ul className={styles.points}>
                    {q.outline.points.map((p, i) => (
                      <li key={`${i}-${p.text}`}>
                        {p.text}
                        {p.source && <span className={styles.source}> ({p.source})</span>}
                      </li>
                    ))}
                  </ul>
                ) : (
                  !q.outline?.keyTerms?.length && <p className={styles.muted}>{t('print.noStrongMatch')}</p>
                )}
              </li>
            ))}
          </ol>
        </section>
      )}
    </article>
  );
}
