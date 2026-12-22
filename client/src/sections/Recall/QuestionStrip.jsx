import { Link } from 'react-router-dom';
import { CalendarPlus, ListChecks } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { cx } from '@/utils/cx';
import { Trans, useT } from '@/i18n';
import { boxOf, MAX_LINKED_BOXES } from './recallLogic';
import styles from './Recall.module.scss';

const STATES = ['known', 'once', 'part', 'none', 'gap'];

/** One box per question of the course: filled = known, half = partly, dashed red = not in the slides, empty = not yet. */
export function QuestionStrip({ questions, currentId }) {
  const t = useT();
  if (!questions.length) return null;
  const linked = questions.length <= MAX_LINKED_BOXES;

  return (
    <ol role="list" className={cx(styles.strip, !linked && styles.dense)} aria-label={t('recall.strip.label')}>
      {questions.map((question, index) => {
        const current = question.id === currentId;
        const name = t('recall.strip.box', { number: index + 1, state: t(`recall.states.${question.state}`) });
        const box = (
          <span className={cx(styles.box, styles[boxOf(question.state)], question.state === 'part' && styles.part, current && styles.current)} aria-hidden="true">
            {linked && index + 1}
          </span>
        );
        return (
          <li key={question.id} aria-current={current || undefined}>
            {linked && !current ? (
              <Link to={`/subjects/${question.subjectId}/questions/${question.id}`} aria-label={name} title={question.text}>
                {box}
              </Link>
            ) : (
              <span className={styles.cell} role="img" aria-label={name} title={question.text}>
                {box}
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}

/** What the boxes mean, with the number of questions in each state. For the eye only: every box has its own name. */
function Legend({ questions }) {
  const t = useT();
  return (
    <ul role="list" className={styles.legend} aria-hidden="true">
      {STATES.map((state) => {
        const count = questions.filter((question) => question.state === state).length;
        return (
          count > 0 && (
            <li key={state}>
              <span className={cx(styles.sample, styles[boxOf(state)], state === 'part' && styles.part)} />
              {t(`courses.states.${state}`)} <strong>{count}</strong>
            </li>
          )
        );
      })}
    </ul>
  );
}

/** "0/12", the sentence that explains it, and a box for every question. */
export function CourseScore({ course, questions, currentId }) {
  const t = useT();
  return (
    <>
      <div>
        <p className={styles.scoreNumber} aria-hidden="true">
          {course.known}
          <span>/{course.total}</span>
        </p>
        <p className={styles.scoreText}>{t('recall.known', { known: course.known, total: course.total })}</p>
      </div>
      <div>
        <QuestionStrip questions={questions} currentId={currentId} />
        <Legend questions={questions} />
      </div>
    </>
  );
}

/** Next to the sheet: the score of the course, the way to its list, and the exam date when it is missing. */
export function CourseMarks({ course, questions, currentId }) {
  const t = useT();
  const list = `/subjects/${course.id}/questions`;
  return (
    <section className={styles.marks} aria-label={course.name}>
      <CourseScore course={course} questions={questions} currentId={currentId} />
      <div className={styles.marksFoot}>
        <Button to={list} variant="secondary" icon={ListChecks}>
          {t('recall.seeList')}
        </Button>
        {!course.examDate && (
          <p className={styles.noDate}>
            <CalendarPlus aria-hidden="true" />
            <span>
              <Trans k="recall.context.noDate" components={{ link: <Link to={list} /> }} />
            </span>
          </p>
        )}
      </div>
    </section>
  );
}
