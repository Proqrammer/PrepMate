import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ListChecks, Moon, Presentation, Sunrise } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { CourseContext } from '@/sections/Recall/CourseContext';
import { CourseMarks } from '@/sections/Recall/QuestionStrip';
import { boxOf, plannedTime } from '@/sections/Recall/recallLogic';
import { returnText } from '@/sections/Recall/returnText';
import { useHeadingFocus } from '@/sections/Recall/useHeadingFocus';
import { useSubjectColour } from '@/hooks/useSubjects';
import sheet from '@/sections/Recall/Recall.module.scss';
import { saveRecallPlan } from '@/services/recall.service';
import { cx } from '@/utils/cx';
import { getErrorMessage } from '@/utils/errors';
import { useT } from '@/i18n';
import styles from './Today.module.scss';

const TIMES = { morning: Sunrise, afterLectures: Presentation, evening: Moon };

function PlanTomorrow({ plan, onPlan }) {
  const t = useT();
  const [error, setError] = useState(null);
  const busy = useRef(false);
  const chosen = plannedTime(plan);

  const choose = async (when) => {
    if (busy.current) return;
    busy.current = true;
    setError(null);
    try {
      onPlan(await saveRecallPlan(when === chosen ? null : when));
    } catch (failure) {
      setError(failure);
    } finally {
      busy.current = false;
    }
  };

  return (
    <section className={styles.plan} aria-labelledby="plan-title">
      <h3 id="plan-title">{t('recall.plan.title')}</h3>
      <div className={styles.times}>
        {Object.entries(TIMES).map(([when, Icon]) => (
          <button key={when} type="button" className={styles.time} aria-pressed={when === chosen} onClick={() => choose(when)}>
            <Icon aria-hidden="true" />
            {t(`recall.plan.options.${when}`)}
          </button>
        ))}
      </div>
      <p role="status" className={styles.soft}>
        {chosen && t(`recall.plan.saved.${chosen}`)}
      </p>
      {error && (
        <p role="alert" className={styles.problem}>
          {getErrorMessage(error)}
        </p>
      )}
    </section>
  );
}

function Result({ question }) {
  const t = useT();
  const box = boxOf(question.state);
  let text = t('recall.end.none', { when: returnText(question.returnsIn ?? 1) });
  if (question.state === 'known' || question.state === 'once') text = t('recall.end.all');
  else if (question.state === 'part') text = t('recall.end.half');
  else if (question.state === 'gap') text = t('recall.end.gap');
  return (
    <li>
      <span className={cx(sheet.sample, sheet[box], question.state === 'part' && sheet.part)} aria-hidden="true" />
      <Link to={`/subjects/${question.subjectId}/questions/${question.id}`}>{question.text}</Link>
      <span className={cx(styles.result, (box === 'full' || box === 'half') && styles.good)}>{text}</span>
    </li>
  );
}

/** After the last question, or a day without one. `view`: 'done' | 'nothingDue' | 'notCovered' | 'pending'. */
export function EndOfDay({ data, questions, view, onPlan, onRetry, retrying, focusAtOnce }) {
  const t = useT();
  const { course, courses, doneToday, plan, target = 3 } = data;
  const colour = useSubjectColour(course.id);
  const heading = useHeadingFocus(view, focusAtOnce);
  const { daysLeft } = course;
  // The day before the only exam there are no "tomorrow's questions".
  const hasTomorrow = !(daysLeft === 0 || daysLeft === 1) || courses.filter((item) => item.total > 0).length > 1;

  return (
    <div className={sheet.layout}>
      <article className={sheet.sheet} data-subject={colour}>
        <CourseContext course={course} day={{ done: Math.min(doneToday.length, target), total: Math.max(doneToday.length, target) }} />
        <div className={styles.body}>
          <div className={styles.text}>
            <h2 ref={heading} tabIndex={-1} className={styles.title}>
              {view === 'done' && t('recall.end.title')}
              {view === 'nothingDue' && t('recall.end.nothingTitle')}
              {view === 'notCovered' && t('recall.end.notCoveredTitle')}
              {view === 'pending' && t('recall.end.pendingTitle')}
            </h2>
            {view === 'nothingDue' && <p>{t('recall.end.nothingText')}</p>}
            {view === 'notCovered' && <p>{t('recall.end.notCoveredText')}</p>}
            {view === 'pending' && <p>{t('recall.end.pendingText')}</p>}
            {(view === 'done' || view === 'nothingDue') && daysLeft > 0 && <p>{t('recall.end.daysLeft', { count: daysLeft })}</p>}
            {view === 'notCovered' && (
              <Button size="lg" to={`/setup?subject=${course.id}`} className={styles.action}>
                {t('recall.gap.addFile')}
              </Button>
            )}
            {view === 'pending' && (
              <Button size="lg" loading={retrying} onClick={onRetry} className={styles.action}>
                {t('recall.compare.lookAgain')}
              </Button>
            )}
          </div>
          {doneToday.length > 0 && (
            <ul role="list" className={styles.rows} aria-label={t('recall.end.results')}>
              {doneToday.map((question) => (
                <Result key={question.id} question={question} />
              ))}
            </ul>
          )}
          {view === 'done' && hasTomorrow && <PlanTomorrow plan={plan} onPlan={onPlan} />}
          {(view === 'done' || view === 'nothingDue') && (
            <Button to={`/subjects/${course.id}/questions`} variant="secondary" icon={ListChecks} className={styles.action}>
              {t('recall.end.oneMore')}
            </Button>
          )}
        </div>
      </article>
      <CourseMarks course={course} questions={questions} />
    </div>
  );
}
