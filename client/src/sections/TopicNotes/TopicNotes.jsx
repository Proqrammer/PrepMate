import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpDown,
  BookOpen,
  Check,
  ChevronDown,
  GripVertical,
  History,
  Lightbulb,
  ListChecks,
  Pencil,
  Printer,
  TriangleAlert,
  UserPen,
} from 'lucide-react';
import { Markdown } from '@/components/Markdown/Markdown';
import { Callout } from '@/components/Callout/Callout';
import { Badge } from '@/components/Badge/Badge';
import { Button } from '@/components/Button/Button';
import { useToast } from '@/hooks/useToast';
import { reorderTopics } from '@/services/notes.service';
import { getErrorMessage } from '@/utils/errors';
import { cx } from '@/utils/cx';
import { TopicEditForm } from '@/sections/NotesEditor/TopicEditForm';
import { HighlightedExplanation } from '@/sections/NotesEditor/HighlightedExplanation';
import { PersonalNote } from '@/sections/NotesEditor/PersonalNote';
import { OrphanNotes } from '@/sections/NotesEditor/OrphanNotes';
import { ReadAloudControls } from '@/components/ReadAloud/ReadAloudControls'; // R3-B
import { topicSegments } from '@/readAloud/segments';
import { SourceMark } from '@/components/SourceMark/SourceMark';
import markStyles from '@/components/SourceMark/SourceMark.module.scss';
import { usePageViewer } from '@/components/PageViewer/pageViewerContext';
import { TopicFigures, TopicFiles } from '@/sections/TopicSources/TopicSources';
import { rehypeSources, sourceIndex } from '@/utils/sources';
import { useT } from '@/i18n';
import styles from './TopicNotes.module.scss';

function TopicContent({ topic, index, notes, onEdit, extras }) {
  const t = useT();
  const toast = useToast();
  const note = notes?.noteFor(topic.id);
  // R3-B: read-aloud (summary → explanation → key points → key terms), sentence highlighted in the article.
  const articleRef = useRef(null);
  const speechSegments = useMemo(() => topicSegments(topic), [topic]);
  // Slide or page of each statement; a click opens its picture.
  const viewer = usePageViewer();
  const sources = useMemo(() => sourceIndex(topic.sources), [topic.sources]);
  const sourcePlugins = useMemo(
    () => [
      [
        rehypeSources,
        {
          find: sources.find,
          className: markStyles.mark,
          describe: ({ material, name, number }) => ({ label: t('sources.pageOf', { name, number }), clickable: viewer.hasImage(material, number) }),
        },
      ],
    ],
    [sources, viewer, t],
  );
  const openSource = (event) => {
    const [material, number] = event.target.closest?.('button[data-source]')?.dataset.source.split(':') ?? [];
    if (material) viewer.open(material, Number(number));
  };
  const wrap = (action, message) => async (...args) => {
    try {
      await action(topic.id, ...args);
      return true;
    } catch (error) {
      toast.error(getErrorMessage(error, message));
      return false;
    }
  };

  return (
    <article ref={articleRef} className={styles.article} aria-labelledby={`topic-title-${topic.id}`}>
      <header className={styles.articleHead}>
        <div className={styles.eyebrowRow}>
          <p className={styles.eyebrow}>{t('topicNotes.topicNumber', { number: index + 1 })}</p>
          {topic.editedByUser && (
            <Badge tone="teal" size="sm" icon={UserPen}>
              {t('topicNotes.editedByYou')}
            </Badge>
          )}
          {topic.keptFromPrevious && (
            <Badge tone="warning" size="sm" icon={History} title={t('topicNotes.keptTitle')}>
              {t('topicNotes.kept')}
            </Badge>
          )}
          {onEdit && (
            <Button variant="secondary" size="sm" icon={Pencil} onClick={onEdit} className={styles.editButton}>
              {t('notesEditor.editTopic')}
            </Button>
          )}
        </div>
        <h2 id={`topic-title-${topic.id}`} className={styles.articleTitle}>
          {topic.title}
        </h2>
        {topic.summary && <p className={styles.summary}>{topic.summary}</p>}
        <ReadAloudControls id={`topic:${topic.id}`} segments={speechSegments} containerRef={articleRef} label={t('topicNotes.listen')} mp3Title={topic.title} />
      </header>

      {extras /* R3-C: local-AI note + simple explanation */}

      {(topic.isSupplementary || topic.missingInfo) && (
        <Callout
          tone="warning"
          icon={TriangleAlert}
          title={topic.isSupplementary ? t('topicNotes.notCovered') : t('topicNotes.someMissing')}
        >
          {topic.isSupplementary && (
            <p>
              {t('topicNotes.supplementary')}
            </p>
          )}
          {topic.missingInfo && <p>{topic.missingInfo}</p>}
        </Callout>
      )}

      {/* The marks inside are buttons, so the keyboard reaches them too. */}
      {topic.explanation && (
        <div onClick={openSource}>
        {notes ? (
          <HighlightedExplanation
            markdown={topic.explanation}
            extraPlugins={sourcePlugins}
            highlights={note?.highlights ?? []}
            onAdd={wrap(notes.addHighlight, t('topicNotes.highlightSaveFailed'))}
            onRecolor={wrap(notes.recolorHighlight, t('topicNotes.highlightChangeFailed'))}
            onRemove={wrap(notes.removeHighlight, t('topicNotes.highlightRemoveFailed'))}
          />
        ) : (
          <Markdown size="lg" rehypePlugins={sourcePlugins}>
            {topic.explanation}
          </Markdown>
        )}
        </div>
      )}

      <TopicFigures files={sources.files} />

      {topic.keyPoints?.length > 0 && (
        <section className={styles.block} aria-labelledby={`kp-${topic.id}`}>
          <h3 id={`kp-${topic.id}`} className={styles.blockTitle}>
            <ListChecks aria-hidden="true" /> {t('common.keyPoints')}
          </h3>
          <ul className={styles.keyPoints}>
            {topic.keyPoints.map((point, i) => (
              <li key={`${i}-${point}`}>
                {point}
                <SourceMark source={sources.find(point)} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {topic.examples?.length > 0 && (
        <section className={styles.block} aria-labelledby={`ex-${topic.id}`}>
          <h3 id={`ex-${topic.id}`} className={styles.blockTitle}>
            <Lightbulb aria-hidden="true" /> {t('common.examples')}
          </h3>
          <div className={styles.examples}>
            {topic.examples.map((example, i) => (
              <div key={`${i}-${example}`} className={styles.example}>
                <Markdown size="sm">{example}</Markdown>
              </div>
            ))}
          </div>
        </section>
      )}

      {topic.keyTerms?.length > 0 && (
        <section className={styles.block} aria-labelledby={`kt-${topic.id}`}>
          <h3 id={`kt-${topic.id}`} className={styles.blockTitle}>
            <BookOpen aria-hidden="true" /> {t('common.keyTerms')}
          </h3>
          <dl className={styles.terms}>
            {topic.keyTerms.map(({ term, definition }, i) => (
              <div key={`${i}-${term}`} className={styles.term}>
                <dt>{term}</dt>
                <dd>
                  {definition}
                  <SourceMark source={sources.find(definition)} />
                </dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      <TopicFiles files={sources.files} />

      {notes && <PersonalNote topic={topic} note={note} onSave={notes.saveNote} />}
    </article>
  );
}

/**
 * Topic list (sticky sidebar on desktop, collapsible on mobile) plus the selected topic's notes.
 * With `subjectId` + `onTopicsChange` the student can edit topics, reorder them (drag or the
 * up/down buttons), highlight the explanation and write personal notes (`notes` = useTopicNotes()).
 */
export function TopicNotes({ topics, selectedId, onSelect, subjectId, onTopicsChange, notes, onExport, renderTopicExtras }) {
  const t = useT();
  const toast = useToast();
  const [listOpen, setListOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [reordering, setReordering] = useState(false);
  const [dragIndex, setDragIndex] = useState(null);
  const [overIndex, setOverIndex] = useState(null);
  const [announcement, setAnnouncement] = useState('');
  const focusAfterMove = useRef(null);
  const moveButtons = useRef(new Map());
  const saveChain = useRef(Promise.resolve());
  const contentRef = useRef(null);
  const editable = Boolean(subjectId && onTopicsChange);

  const index = Math.max(
    0,
    topics.findIndex((topic) => topic.id === selectedId),
  );
  const topic = topics[index];
  const previous = topics[index - 1];
  const next = topics[index + 1];

  useEffect(() => {
    // Bring the new topic's heading into view when switching (mainly for mobile).
    const node = contentRef.current;
    if (node && node.getBoundingClientRect().top < 0) node.scrollIntoView({ block: 'start' });
  }, [topic?.id, editingId]);

  useEffect(() => {
    if (!focusAfterMove.current) return;
    const { id, direction } = focusAfterMove.current;
    focusAfterMove.current = null;
    const button = moveButtons.current.get(`${id}-${direction}`) ?? moveButtons.current.get(`${id}-${direction === 'up' ? 'down' : 'up'}`);
    button?.focus();
  }, [topics]);

  const select = (id) => {
    onSelect(id);
    setListOpen(false);
    setEditingId(null);
  };

  const move = (from, to, direction) => {
    if (to < 0 || to >= topics.length || from === to) return;
    const before = topics;
    const reordered = [...topics];
    const [item] = reordered.splice(from, 1);
    reordered.splice(to, 0, item);
    onTopicsChange(reordered.map((t, order) => ({ ...t, order })));
    setAnnouncement(t('topicNotes.moved', { title: item.title, position: to + 1, total: topics.length }));
    if (direction) focusAfterMove.current = { id: item.id, direction };
    const ids = reordered.map((t) => t.id);
    saveChain.current = saveChain.current
      .then(() => reorderTopics(subjectId, ids))
      .catch((error) => {
        onTopicsChange(before);
        toast.error(getErrorMessage(error, t('topicNotes.orderFailed')));
      });
  };

  const handleSaved = (saved) => {
    onTopicsChange((current) => current.map((t) => (t.id === saved.id ? saved : t)));
    setEditingId(null);
  };

  const editing = editable && editingId === topic.id;

  return (
    <div className={styles.layout}>
      <nav className={styles.sidebar} aria-label={t('common.topics')}>
        <button
          type="button"
          className={styles.toggle}
          aria-expanded={listOpen}
          aria-controls="topic-list"
          onClick={() => setListOpen((open) => !open)}
        >
          <span>
            {t('topicNotes.topicOf', { number: index + 1, total: topics.length })}
          </span>
          <ChevronDown className={cx(styles.chevron, listOpen && styles.chevronOpen)} aria-hidden="true" />
        </button>
        <div className={cx(styles.listWrap, listOpen && styles.listOpen)}>
          {editable && (
            <div className={styles.sidebarTools}>
              <Button
                variant={reordering ? 'primary' : 'ghost'}
                size="sm"
                icon={reordering ? Check : ArrowUpDown}
                onClick={() => setReordering((on) => !on)}
                aria-pressed={reordering}
              >
                {reordering ? t('common.done') : t('topicNotes.reorder')}
              </Button>
              {onExport && (
                <Button variant="ghost" size="sm" icon={Printer} onClick={onExport}>
                  {t('topicNotes.printExport')}
                </Button>
              )}
            </div>
          )}
          {reordering && (
            <p className={styles.reorderHint} id="reorder-hint">
              {t('topicNotes.reorderHint')}
            </p>
          )}
          <ol id="topic-list" className={styles.list} role="list" aria-describedby={reordering ? 'reorder-hint' : undefined}>
            {topics.map((item, itemIndex) =>
              reordering ? (
                <li
                  key={item.id}
                  className={cx(
                    styles.reorderItem,
                    dragIndex === itemIndex && styles.dragging,
                    overIndex === itemIndex && dragIndex !== itemIndex && styles.dropTarget,
                  )}
                  draggable
                  onDragStart={(event) => {
                    setDragIndex(itemIndex);
                    event.dataTransfer.effectAllowed = 'move';
                    event.dataTransfer.setData('text/plain', item.id);
                  }}
                  onDragOver={(event) => {
                    event.preventDefault();
                    setOverIndex(itemIndex);
                  }}
                  onDragEnd={() => {
                    setDragIndex(null);
                    setOverIndex(null);
                  }}
                  onDrop={(event) => {
                    event.preventDefault();
                    if (dragIndex !== null) move(dragIndex, itemIndex);
                    setDragIndex(null);
                    setOverIndex(null);
                  }}
                >
                  <GripVertical className={styles.grip} aria-hidden="true" />
                  <span className={styles.topicNumber}>{itemIndex + 1}</span>
                  <span className={styles.topicName}>{item.title}</span>
                  <span className={styles.moveButtons}>
                    <Button
                      ref={(node) => moveButtons.current.set(`${item.id}-up`, node)}
                      variant="ghost"
                      size="sm"
                      iconOnly
                      icon={ArrowUp}
                      disabled={itemIndex === 0}
                      onClick={() => move(itemIndex, itemIndex - 1, 'up')}
                    >
                      {t('topicNotes.moveUp', { title: item.title })}
                    </Button>
                    <Button
                      ref={(node) => moveButtons.current.set(`${item.id}-down`, node)}
                      variant="ghost"
                      size="sm"
                      iconOnly
                      icon={ArrowDown}
                      disabled={itemIndex === topics.length - 1}
                      onClick={() => move(itemIndex, itemIndex + 1, 'down')}
                    >
                      {t('topicNotes.moveDown', { title: item.title })}
                    </Button>
                  </span>
                </li>
              ) : (
                <li key={item.id}>
                  <button
                    type="button"
                    className={cx(styles.topicButton, item.id === topic.id && styles.topicActive)}
                    aria-current={item.id === topic.id ? 'true' : undefined}
                    onClick={() => select(item.id)}
                  >
                    <span className={styles.topicNumber}>{itemIndex + 1}</span>
                    <span className={styles.topicName}>{item.title}</span>
                    {item.editedByUser && (
                      <span className={styles.editedDot} title={t('topicNotes.editedByYou')}>
                        <UserPen aria-hidden="true" />
                        <span className="visually-hidden">{t('topicNotes.editedByYou')}</span>
                      </span>
                    )}
                    {(item.isSupplementary || item.missingInfo) && (
                      <Badge tone="warning" size="sm" title={t('topicNotes.hasMissing')}>
                        <TriangleAlert aria-hidden="true" />
                        <span className="visually-hidden">{t('topicNotes.hasMissing')}</span>
                      </Badge>
                    )}
                  </button>
                </li>
              ),
            )}
          </ol>
          <p className="visually-hidden" aria-live="polite">
            {announcement}
          </p>
          {notes?.orphans.length > 0 && <OrphanNotes notes={notes.orphans} onDelete={notes.deleteNote} />}
        </div>
      </nav>

      <div className={styles.content} ref={contentRef}>
        {editing ? (
          <TopicEditForm key={topic.id} topic={topic} onSaved={handleSaved} onCancel={() => setEditingId(null)} />
        ) : (
          <TopicContent
            topic={topic}
            index={index}
            notes={editable ? notes : null}
            onEdit={editable ? () => setEditingId(topic.id) : null}
            extras={renderTopicExtras?.(topic)}
          />
        )}
        {!editing && (
          <div className={styles.pager}>
            {previous ? (
              <Button variant="secondary" icon={ArrowLeft} onClick={() => select(previous.id)} className={styles.pagerButton}>
                <span className={styles.pagerLabel}>{t('common.previous')}</span>
                <span className={styles.pagerTitle}>{previous.title}</span>
              </Button>
            ) : (
              <span />
            )}
            {next && (
              <Button variant="secondary" iconRight={ArrowRight} onClick={() => select(next.id)} className={styles.pagerButton}>
                <span className={styles.pagerLabel}>{t('common.next')}</span>
                <span className={styles.pagerTitle}>{next.title}</span>
              </Button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
