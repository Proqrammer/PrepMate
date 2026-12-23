import { useCallback } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, CalendarDays, LoaderCircle, PenLine, Plus, Presentation, Upload } from 'lucide-react';
import { SubjectCover } from '@/components/SubjectCover/SubjectCover';
import { Button } from '@/components/Button/Button';
import { useJobPolling } from '@/hooks/useJobPolling';
import { useOcrPolling } from '@/hooks/useOcrPolling';
import { useSubjectColour } from '@/hooks/useSubjects';
import { useToast } from '@/hooks/useToast';
import { CourseScore } from '@/sections/Recall/QuestionStrip';
import { addRecallQuestions } from '@/services/recall.service';
import { updateSubject } from '@/services/subjects.service';
import { toDateInputValue, todayInputValue } from '@/utils/formatDate';
import { useT } from '@/i18n';
import { CourseSettings } from './CourseSettings';
import { InlineEdit } from './InlineEdit';
import { QuestionRows } from './QuestionRows';
import { Suggestions } from './Suggestions';
import { examLine } from './courseList';
import styles from './Course.module.scss';

const MAX_QUESTION = 1500;

/** `data`: { course, questions, subject, materials, latestJob } */
export function CourseView({ data, reload, setData }) {
  const t = useT();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const { course, questions, subject, materials } = data;
  const colour = useSubjectColour(subject.id);

  // New topics change which slides belong to a question, and which questions can be suggested.
  const { active: sorting } = useJobPolling(data.latestJob, { onComplete: reload, onFailed: reload });
  const updateMaterial = useCallback(
    (updated) => {
      setData((current) => ({ ...current, materials: current.materials.map((item) => (item.id === updated.id ? { ...item, ...updated } : item)) }));
      if (updated.status !== 'processing') reload();
    },
    [setData, reload],
  );
  useOcrPolling(subject.id, materials, updateMaterial);
  const reading = materials.some((material) => material.status === 'processing');

  const suggesting = questions.length === 0 || params.get('suggest') === '1';
  const setSuggesting = (on) => setParams(on ? { suggest: '1' } : {}, { replace: true });
  const canPractise = questions.some((question) => question.state !== 'gap');

  const saveSubject = (saved) => {
    setData((current) => ({ ...current, subject: { ...current.subject, ...saved } }));
    reload(); // the dates of the questions depend on the exam date
  };
  const showAdded = (added) => {
    toast.success(t('courses.added', { count: added.length }));
    setData((current) => {
      const known = new Set(current.questions.map((question) => question.id));
      return { ...current, questions: [...current.questions, ...added.filter((question) => !known.has(question.id))] };
    });
    setSuggesting(false);
    reload();
  };

  return (
    <div className={styles.page} data-subject={colour}>
      <header className={styles.cover}>
        <SubjectCover subjectId={subject.id} place="head" />
        <div className={styles.coverText}>
          <Link to={`/subjects/${subject.id}`} className={styles.back}>
            <ArrowLeft aria-hidden="true" />
            {t('courses.allTools')}
          </Link>
          <h1 className={styles.title}>{subject.name}</h1>
        </div>
        {canPractise && (
          <Button to={`/today?subject=${subject.id}`} size="lg" variant={suggesting ? 'secondary' : 'accent'} icon={PenLine}>
            {t('courses.continue')}
          </Button>
        )}
      </header>

      <section className={styles.overview} aria-label={t('common.progress')}>
        {questions.length > 0 && (
          <div className={styles.score}>
            <CourseScore course={course} questions={questions} />
          </div>
        )}
        <div className={styles.examDate}>
          <p>
            <CalendarDays aria-hidden="true" />
            {examLine(subject.examDate)}
          </p>
          <InlineEdit
            openLabel={subject.examDate ? t('courses.changeDate') : t('courses.addDate')}
            openSize="sm"
            name="examDate"
            type="date"
            label={t('courses.examDate')}
            hint={t('courses.examDateHint')}
            min={todayInputValue()}
            initial={toDateInputValue(subject.examDate)}
            validate={(value, input) => ((value && value < todayInputValue()) || input?.validity.badInput ? t('courses.datePast') : '')}
            onSave={async (value) => saveSubject(await updateSubject(subject.id, { examDate: value || null }))}
          />
        </div>
        {questions.length > 0 && !canPractise && !sorting && !reading && (
          <div className={styles.notice}>
            <p>{course.hasMaterials ? t('courses.nothingCovered') : t('courses.noSlides')}</p>
            <Button to={`/setup?subject=${subject.id}`} icon={Upload}>
              {t('courses.addSlides')}
            </Button>
          </div>
        )}
        {(sorting || reading) && (
          <p className={styles.working} role="status">
            <LoaderCircle aria-hidden="true" />
            {reading ? t('courses.reading') : t('courses.sorting')}
          </p>
        )}
      </section>

      {suggesting && (
        <Suggestions
          subjectId={subject.id}
          hasMaterials={course.hasMaterials}
          preparing={sorting || reading}
          onAdded={showAdded}
          onClose={questions.length ? () => setSuggesting(false) : null}
        />
      )}

      <section className={styles.questions} aria-labelledby="course-questions">
        <div className={styles.toolbar}>
          <h2 id="course-questions" className={styles.heading}>
            {t('courses.questions')}
          </h2>
          <InlineEdit
            openLabel={t('courses.addQuestion')}
            openIcon={Plus}
            name="text"
            multiline
            rows={3}
            label={t('courses.yourQuestion')}
            initial=""
            maxLength={MAX_QUESTION}
            submitLabel={t('common.add')}
            validate={(value) => (value.trim().length < 3 ? t('courses.questionShort') : '')}
            onSave={async (text) => showAdded(await addRecallQuestions(subject.id, [{ text }], 'own'))}
          />
          {!suggesting && (
            <Button variant="ghost" icon={Presentation} onClick={() => setSuggesting(true)}>
              {t('courses.suggest.title')}
            </Button>
          )}
        </div>
        {questions.length > 0 && <QuestionRows subjectId={subject.id} questions={questions} />}
      </section>

      <CourseSettings subject={subject} materials={materials} onRenamed={saveSubject} />
    </div>
  );
}
