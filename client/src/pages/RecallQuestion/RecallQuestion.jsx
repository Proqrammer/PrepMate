import { useCallback } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { ErrorState } from '@/components/ErrorState/ErrorState';
import { PageHeader } from '@/components/PageHeader/PageHeader';
import { PageLoader } from '@/components/Spinner/Spinner';
import { useFetch } from '@/hooks/useAsync';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { CourseContext } from '@/sections/Recall/CourseContext';
import { CourseMarks } from '@/sections/Recall/QuestionStrip';
import { RecallFlow } from '@/sections/Recall/RecallFlow';
import { localDay } from '@/sections/Recall/recallLogic';
import { useCourseQuestions } from '@/sections/Recall/useCourseQuestions';
import { getRecallQuestion } from '@/services/recall.service';
import { useT } from '@/i18n';
import styles from '@/sections/Recall/Recall.module.scss';

/** One question chosen from the list of a course. */
export default function RecallQuestion() {
  const t = useT();
  const navigate = useNavigate();
  const { subjectId, questionId } = useParams();
  const [params] = useSearchParams();
  const fromLastDay = params.get('from') === 'last-day'; // go back to where the question was chosen
  const listPath = `/subjects/${subjectId}/${fromLastDay ? 'last-day' : 'questions'}`;
  const fetcher = useCallback((signal) => getRecallQuestion(questionId, { signal }), [questionId]);
  const { data, error, initialLoading, reload, setData } = useFetch(fetcher);
  const { questions } = useCourseQuestions(data ? data.course.id : null);
  useDocumentTitle(data?.question.text ?? t('recall.question.title'));

  if (initialLoading) return <PageLoader label={t('recall.question.loading')} />;
  if (!data) {
    return (
      <div className={styles.lost}>
        <ErrorState title={t('recall.question.failed')} error={error} onRetry={reload} />
        <Button to={listPath} variant="ghost" icon={ArrowLeft}>
          {t('recall.seeList')}
        </Button>
      </div>
    );
  }

  const { question, course } = data;
  const number = questions.findIndex((item) => item.id === question.id) + 1;
  const place = [
    number > 0 && t('recall.context.place', { number, total: questions.length }),
    question.lastAnsweredOn === localDay() && t('recall.context.answered'),
  ];

  return (
    <div className={styles.page}>
      <PageHeader title={course.name} back={{ to: listPath, label: fromLastDay ? t('lastDay.title') : t('recall.seeList') }} />
      <RecallFlow
        key={question.id}
        question={question}
        course={course}
        number={number}
        context={<CourseContext course={course} showName={false} place={place.filter(Boolean).join(' ')} state={question.state} />}
        saveLabel={t('recall.question.save')}
        focusAtOnce
        onRefresh={(fresh) => setData((current) => ({ ...current, question: fresh }))}
        onSaved={() => navigate(listPath)}
      >
        <CourseMarks course={course} questions={questions} currentId={question.id} />
      </RecallFlow>
    </div>
  );
}
