import { Link } from 'react-router-dom';
import { BookA, BookOpen, Layers, X } from 'lucide-react';
import { relationsOf } from './graphModel';
import { t, useT } from '@/i18n';
import styles from './ConceptMap.module.scss';

const LEVEL_TEXT = { get weak() { return t('conceptMap.levelWeak'); }, get developing() { return t('mastery.levels.developing'); }, get strong() { return t('mastery.levels.strong'); }, get not_started() { return t('conceptMap.notPractised'); } };

/** Details of the selected node: definition, topics, connections and links to notes/flashcards. */
export function ConceptPanel({ node, graph, topicsById, onSelect, onClose }) {
  const t = useT();
  if (!node) return null;
  const relations = relationsOf(graph, node.id);
  const isTopic = node.type === 'topic';
  const stats = [];
  if (!isTopic) {
    if (node.frequency) stats.push(t('conceptMap.usedTimes', { count: node.frequency }));
    if (node.questionCount) stats.push(t('units.practiceQuestions', { count: node.questionCount }));
    if (node.examCount) stats.push(t('units.examQuestions', { count: node.examCount }));
  }

  return (
    <section className={styles.panel} aria-labelledby="concept-panel-title" aria-live="polite">
      <header className={styles.panelHeader}>
        <div>
          <p className={styles.panelKind}>{isTopic ? t('common.topic') : t('conceptMap.keyTerm')}</p>
          <h3 id="concept-panel-title" className={styles.panelTitle}>
            {node.label}
          </h3>
        </div>
        <button type="button" className={styles.panelClose} onClick={onClose} aria-label={t('conceptMap.closeDetails')}>
          <X aria-hidden="true" />
        </button>
      </header>

      {isTopic ? (
        <>
          {LEVEL_TEXT[node.level] && <p className={styles.panelMeta}>{LEVEL_TEXT[node.level]}</p>}
          {node.summary && <p className={styles.definition}>{node.summary}</p>}
        </>
      ) : (
        <>
          <p className={styles.definition}>{node.definition}</p>
          {stats.length > 0 && <p className={styles.panelMeta}>{stats.join(' · ')}</p>}
          <ul className={styles.topicChips} aria-label={t('common.topics')}>
            {node.topicIds.map((id) => (
              <li key={id}>
                <button type="button" className={`${styles.chip} ${styles[`c${topicsById.get(id)?.color ?? 0}`]}`} onClick={() => onSelect(`topic:${id}`)}>
                  <span className={styles.chipDot} aria-hidden="true" />
                  {topicsById.get(id)?.title ?? t('common.topic')}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      <div className={styles.panelLinks}>
        <Link to={`?tab=notes&topic=${node.topicId}`} className={styles.panelLink}>
          <BookOpen aria-hidden="true" /> {t('conceptMap.openNotes')}
        </Link>
        <Link to="?tab=flashcards" className={styles.panelLink}>
          <Layers aria-hidden="true" /> {t('subject.tabs.flashcards')}
        </Link>
        {!isTopic && (
          <Link to="?tab=glossary" className={styles.panelLink}>
            <BookA aria-hidden="true" /> {t('subject.tabs.glossary')}
          </Link>
        )}
      </div>

      {relations.length > 0 && (
        <div className={styles.relations}>
          {relations.map((group) => (
            <div key={`${group.kind}-${group.dir}`}>
              <h4 className={styles.relationTitle}>{group.label}</h4>
              <ul className={styles.relationList}>
                {group.ids.slice(0, 12).map((id) => {
                  const other = graph.byId.get(id);
                  if (!other) return null;
                  return (
                    <li key={id}>
                      <button type="button" className={styles.relationButton} onClick={() => onSelect(id)}>
                        {other.label}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
