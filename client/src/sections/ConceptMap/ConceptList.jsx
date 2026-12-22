import { relationsOf } from './graphModel';
import { useT } from '@/i18n';
import styles from './ConceptMap.module.scss';

/** Keyboard- and screen-reader-friendly alternative to the graph: topics, their terms and links. */
export function ConceptList({ graph, topics, selectedId, matches, onSelect }) {
  const t = useT();
  const termsOf = (topicId) =>
    graph.nodes
      .filter((n) => n.type === 'term' && n.topicIds[0] === topicId)
      .sort((a, b) => (b.weight ?? 0) - (a.weight ?? 0));

  return (
    <div className={styles.list}>
      {topics
        .filter((t) => graph.byId.has(`topic:${t.id}`))
        .map((topic) => {
          const terms = termsOf(topic.id);
          return (
            <section key={topic.id} className={styles.listTopic} aria-labelledby={`map-list-${topic.id}`}>
              <h3 id={`map-list-${topic.id}`} className={styles.listTopicTitle}>
                <span className={`${styles.chipDot} ${styles[`c${topic.color}`]}`} aria-hidden="true" />
                <button
                  type="button"
                  className={styles.listTopicButton}
                  aria-pressed={selectedId === `topic:${topic.id}`}
                  onClick={() => onSelect(`topic:${topic.id}`)}
                >
                  {topic.title}
                </button>
                <span className={styles.listCount}>{t('units.terms', { count: terms.length })}</span>
              </h3>
              {terms.length > 0 && (
                <ul className={styles.listTerms}>
                  {terms.map((term) => {
                    const links = relationsOf(graph, term.id)
                      .filter((g) => g.kind !== 'contains')
                      .flatMap((g) => g.ids)
                      .filter((id, i, all) => all.indexOf(id) === i && graph.byId.get(id)?.type === 'term')
                      .slice(0, 5);
                    return (
                      <li key={term.id} className={matches.has(term.id) ? styles.listMatch : undefined}>
                        <button
                          type="button"
                          className={styles.listTerm}
                          aria-pressed={selectedId === term.id}
                          onClick={() => onSelect(term.id)}
                        >
                          {term.label}
                        </button>
                        <span className={styles.listDefinition}> — {term.definition}</span>
                        {links.length > 0 && (
                          <span className={styles.listLinks}>
                            {' '}
                            {t('conceptMap.related')}{' '}
                            {links.map((id, i) => (
                              <span key={id}>
                                {i > 0 && ', '}
                                <button type="button" className={styles.relationButton} onClick={() => onSelect(id)}>
                                  {graph.byId.get(id).label}
                                </button>
                              </span>
                            ))}
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          );
        })}
    </div>
  );
}
