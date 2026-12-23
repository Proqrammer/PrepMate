import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { TopicNotes } from '@/sections/TopicNotes/TopicNotes';
import { useTopicNotes } from '@/hooks/useTopicNotes';
import { useLocalAi } from '@/hooks/useLocalAi';
import { LocalAiSubjectPanel } from '@/sections/LocalAi/LocalAiSubjectPanel';
import { NotesViewSwitch } from '@/sections/LocalAi/NotesViewSwitch';
import { TopicLocalAi } from '@/sections/LocalAi/TopicLocalAi';
import { applyTranslation } from '@/utils/localAi';
import localAiStyles from '@/sections/LocalAi/LocalAi.module.scss';

// Then the way to continue stands here too; its settings are with the files.
const UNFINISHED = ['interrupted', 'partial'];

/**
 * Notes tab: topic notes with editing, highlights, personal notes, reordering and print/export (#5, #9a).
 * R3-C: optional local AI — "Original / Translated" view (translated view is read-only), simple
 * explanation per topic, status/progress card.
 */
export function NotesTab({ subjectId, topics, selectedId, onSelect, onTopicsChange }) {
  const navigate = useNavigate();
  const notes = useTopicNotes(subjectId);
  const localAi = useLocalAi(subjectId);
  const translated = localAi.view === 'translated';
  const shownTopics = useMemo(
    () => (translated ? topics.map((topic) => applyTranslation(topic, localAi.byTopic.get(topic.id))) : topics),
    [translated, topics, localAi.byTopic],
  );

  return (
    <div className={localAiStyles.notesPage}>
      {localAi.visible && (
        <div className={localAiStyles.notesTop}>
          <NotesViewSwitch localAi={localAi} />
          {(localAi.active || UNFINISHED.includes(localAi.info?.run?.status)) && <LocalAiSubjectPanel localAi={localAi} collapsible />}
        </div>
      )}
      <TopicNotes
        subjectId={subjectId}
        topics={shownTopics}
        selectedId={selectedId}
        onSelect={onSelect}
        onTopicsChange={translated ? undefined : onTopicsChange}
        notes={notes}
        onExport={() => navigate(`/subjects/${subjectId}/print`)}
        renderTopicExtras={(topic) => (
          <TopicLocalAi topic={topic} translation={localAi.byTopic.get(topic.id)} view={localAi.view} model={localAi.info?.model} />
        )}
      />
    </div>
  );
}
