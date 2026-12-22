import { Check } from 'lucide-react';
import { formatLongDate } from '@/utils/formatDate';
import { cx } from '@/utils/cx';
import { useT } from '@/i18n';
import { boxOf } from './recallLogic';
import styles from './Recall.module.scss';

/** Three boxes for the day: a tick for what is done, white for the question on the sheet. */
function DayBoxes({ done, total, current }) {
  return (
    <span className={styles.dayBoxes} aria-hidden="true">
      {Array.from({ length: total }, (_, index) => (
        <span key={index} className={cx(index < done && styles.dayDone, index + 1 === current && styles.dayNow)}>
          {index < done ? <Check /> : index + 1}
        </span>
      ))}
    </span>
  );
}

/**
 * The coloured head of the sheet: course, exam date, `place` ("Question 1 of 3 today.") and at the right
 * the boxes of the day ({ done, total, current }) or the `state` of the question.
 */
export function CourseContext({ course, place, day = null, state = null, showName = true }) {
  const t = useT();
  const date = formatLongDate(course.examDate);
  let exam = null;
  if (date && course.daysLeft === 0) exam = t('recall.context.examToday');
  else if (date) exam = t(course.daysLeft < 0 ? 'recall.context.examPast' : 'recall.context.exam', { date });

  return (
    <div className={styles.band}>
      <div className={styles.bandText}>
        {showName && <p className={styles.bandName}>{course.name}</p>}
        {place && <p className={showName ? styles.bandLine : styles.bandName}>{place}</p>}
        {exam && <p className={styles.bandLine}>{exam}</p>}
      </div>
      {day && <DayBoxes {...day} />}
      {state && (
        <span className={styles.bandState}>
          <span className={cx(styles.sample, styles[boxOf(state)], state === 'part' && styles.part)} aria-hidden="true" />
          {t(`courses.states.${state}`)}
        </span>
      )}
    </div>
  );
}
