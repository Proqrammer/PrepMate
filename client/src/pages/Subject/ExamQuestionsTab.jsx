import { ExamQuestions } from '@/sections/ExamQuestions/ExamQuestions';

/** Subject tab `exam-questions`: the lecturer's official exam questions (see sections/ExamQuestions). */
export function ExamQuestionsTab({ subjectId, topicCount, focusId, onGoToMaterials, onMaterialsAdded }) {
  return (
    <ExamQuestions
      subjectId={subjectId}
      topicCount={topicCount}
      focusId={focusId}
      onGoToMaterials={onGoToMaterials}
      onMaterialsAdded={onMaterialsAdded}
    />
  );
}
