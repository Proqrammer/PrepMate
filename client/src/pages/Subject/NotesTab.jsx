import { useNavigate } from 'react-router-dom';
import { TopicNotes } from '@/sections/TopicNotes/TopicNotes';
import { useTopicNotes } from '@/hooks/useTopicNotes';
import { useLocalAi } from '@/hooks/useLocalAi';
import { LocalAiSubjectPanel } from '@/sections/LocalAi/LocalAiSubjectPanel';
import { TopicLocalAi } from '@/sections/LocalAi/TopicLocalAi';
import localAiStyles from '@/sections/LocalAi/LocalAi.module.scss';

// Then the way to continue stands here too; its settings are with the files.
const UNFINISHED = ['interrupted', 'partial'];

/**
 * Notes tab: topic notes with editing, highlights, personal notes, reordering and print/export (#5, #9a).
 * R3-C: optional local AI — simple explanation per topic and status/progress card.
 */
export function NotesTab({ subjectId, topics, selectedId, onSelect, onTopicsChange }) {
  const navigate = useNavigate();
  const notes = useTopicNotes(subjectId);
  const localAi = useLocalAi(subjectId);
  const showPanel = localAi.visible && (localAi.active || UNFINISHED.includes(localAi.info?.run?.status));

  return (
    <div className={localAiStyles.notesPage}>
      {showPanel && (
        <div className={localAiStyles.notesTop}>
          <LocalAiSubjectPanel localAi={localAi} collapsible />
        </div>
      )}
      <TopicNotes
        subjectId={subjectId}
        topics={topics}
        selectedId={selectedId}
        onSelect={onSelect}
        onTopicsChange={onTopicsChange}
        notes={notes}
        onExport={() => navigate(`/subjects/${subjectId}/print`)}
        renderTopicExtras={(topic) => (
          <TopicLocalAi translation={localAi.byTopic.get(topic.id)} />
        )}
      />
    </div>
  );
}
