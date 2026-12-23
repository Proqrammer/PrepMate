import { useMemo } from 'react';
import { Glossary } from '@/sections/Glossary/Glossary';
import { useLocalAi } from '@/hooks/useLocalAi';
import { NotesViewSwitch } from '@/sections/LocalAi/NotesViewSwitch';
import { applyTranslation } from '@/utils/localAi';
import localAiStyles from '@/sections/LocalAi/LocalAi.module.scss';

/** Glossary tab; R3-C: with local-AI translations, an "Original / Translated" switch for the definitions. */
export function GlossaryTab({ subjectId, topics }) {
  const localAi = useLocalAi(subjectId);
  const translated = localAi.view === 'translated';
  const shown = useMemo(
    () => (translated ? topics.map((topic) => applyTranslation(topic, localAi.byTopic.get(topic.id))) : topics),
    [translated, topics, localAi.byTopic],
  );
  return (
    <div className={localAiStyles.notesPage}>
      {localAi.hasTranslations && (
        <div className={localAiStyles.notesTop}>
          <NotesViewSwitch localAi={localAi} hint={false} />
        </div>
      )}
      <div data-swap-area="notes-text">
        <Glossary topics={shown} />
      </div>
    </div>
  );
}
