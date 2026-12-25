import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ErrorState } from '@/components/ErrorState/ErrorState';
import { PageHeader } from '@/components/PageHeader/PageHeader';
import { Select } from '@/components/Select/Select';
import { PageLoader } from '@/components/Spinner/Spinner';
import { useFetch } from '@/hooks/useAsync';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { CourseContext } from '@/sections/Recall/CourseContext';
import { CourseMarks } from '@/sections/Recall/QuestionStrip';
import { RecallFlow } from '@/sections/Recall/RecallFlow';
import { placeToday, todayView } from '@/sections/Recall/recallLogic';
import { useCourseQuestions } from '@/sections/Recall/useCourseQuestions';
import { getRecallToday } from '@/services/recall.service';
import { useT } from '@/i18n';
import { EndOfDay } from './EndOfDay';
import { FirstFile } from '@/sections/StartFile/FirstFile';
import { FirstStep } from './FirstStep';
import { AlsoToday } from './AlsoToday';
import styles from '@/sections/Recall/Recall.module.scss';

/** Three questions a day: the page is the next question itself, and the end of the day after the last one. */
export default function Today() {
  const t = useT();
  const [searchParams, setSearchParams] = useSearchParams();
  const subjectId = searchParams.get('subject') ?? '';
  const [round, setRound] = useState(0); // answers saved in this visit
  const [nextError, setNextError] = useState(null); // saved, but the next question did not load

  const fetcher = useCallback((signal) => getRecallToday({ subjectId, signal }), [subjectId]);
  const { data, error, loading, initialLoading, reload, setData } = useFetch(fetcher);
  const course = data?.course;
  const { questions, reload: reloadQuestions } = useCourseQuestions(course?.total ? course.id : null);
  useDocumentTitle(t('recall.today.title'));

  const wanted = useRef(subjectId);
  useEffect(() => {
    wanted.current = subjectId;
  }, [subjectId]);

  const loadNext = async () => {
    try {
      const fresh = await getRecallToday({ subjectId: course.id }); // stay with this course until its day is done
      if (wanted.current !== subjectId) return; // another course was chosen meanwhile
      setNextError(null);
      setData(fresh);
      setRound((count) => count + 1);
      reloadQuestions();
    } catch (failure) {
      if (wanted.current === subjectId) setNextError(failure);
    }
  };

  const withQuestions = (data?.courses ?? []).filter((item) => item.total > 0 || item.id === course?.id);
  const switcher = withQuestions.length > 1 && course && (
    <Select
      className={styles.switcher}
      label={t('recall.today.course')}
      hideLabel
      options={withQuestions.map((item) => ({ value: item.id, label: item.name }))}
      value={course.id}
      onChange={(event) => {
        setNextError(null);
        setRound(0);
        setSearchParams({ subject: event.target.value }, { replace: true });
      }}
    />
  );

  if (initialLoading) return <PageLoader label={t('recall.loading')} />;
  if (nextError) return <ErrorState title={t('recall.today.nextFailed')} error={nextError} onRetry={loadNext} />;
  if (!data) return <ErrorState title={t('recall.today.failed')} error={error} onRetry={reload} />;

  const view = todayView(data, questions);
  const place = placeToday(data);
  let content;
  if (view === 'start') content = <FirstFile />;
  else if (view === 'noQuestions') content = <FirstStep courses={course ? [course] : data.courses} />;
  else if (view === 'question') {
    content = (
      <RecallFlow
        key={`${data.next.id}-${round}`}
        question={data.next}
        course={course}
        number={place.number}
        context={
          <CourseContext
            course={course}
            place={t('recall.context.today', place)}
            day={{ done: data.doneToday.length, total: place.total, current: place.number }}
          />
        }
        saveLabel={place.number < place.total ? t('recall.today.next') : t('recall.today.finish')}
        focusAtOnce={round > 0}
        onSaved={loadNext}
        onRefresh={(question) => setData((current) => ({ ...current, next: question }))}
      >
        <CourseMarks course={course} questions={questions} currentId={data.next.id} />
      </RecallFlow>
    );
  } else {
    content = (
      <EndOfDay
        key={round}
        data={data}
        questions={questions}
        view={view}
        focusAtOnce={round > 0}
        onRetry={() => {
          reload();
          reloadQuestions();
        }}
        retrying={loading}
        onDate={reload}
        onPlan={(plan) => setData((current) => ({ ...current, plan }))}
      />
    );
  }

  return (
    <div className={styles.page}>
      <PageHeader title={t('header.dailyQuestions')} actions={switcher} />
      {content}
      {view !== 'start' && <AlsoToday />}
    </div>
  );
}
