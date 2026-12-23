import { useNavigate } from 'react-router-dom';
import { TopicNotes } from '@/sections/TopicNotes/TopicNotes';
import { useTopicNotes } from '@/hooks/useTopicNotes';

/**
 * Notes tab: topic notes with editing, highlights, personal notes, reordering and print/export (#5, #9a).
 */
export function NotesTab({ subjectId, topics, selectedId, onSelect, onTopicsChange }) {
  const navigate = useNavigate();
  const notes = useTopicNotes(subjectId);

  return (
    <TopicNotes
      subjectId={subjectId}
      topics={topics}
      selectedId={selectedId}
      onSelect={onSelect}
      onTopicsChange={onTopicsChange}
      notes={notes}
      onExport={() => navigate(`/subjects/${subjectId}/print`)}
    />
  );
}
