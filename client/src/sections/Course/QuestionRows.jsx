import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { cx } from '@/utils/cx';
import { useT } from '@/i18n';
import { boxOf } from '@/sections/Recall/recallLogic';
import sheet from '@/sections/Recall/Recall.module.scss';
import { groupQuestions, stateTone } from './courseList';
import styles from './Course.module.scss';

const TONES = { knows: styles.knows, quiet: styles.quietState, problem: styles.gapState };

/** The question list of a course under its headings; every row opens the question. The numbers are those of the boxes. */
export function QuestionRows({ subjectId, questions }) {
  const t = useT();
  const groups = groupQuestions(questions);
  const numbers = new Map(questions.map((question, index) => [question.id, index + 1]));
  return groups.map((group) => (
    <section key={group.title} className={styles.group}>
      {(group.title || groups.length > 1) && <h3 className={styles.subtitle}>{group.title || t('courses.otherQuestions')}</h3>}
      <ul role="list" className={styles.rows}>
        {group.questions.map((question) => (
          <li key={question.id}>
            <Link to={`/subjects/${subjectId}/questions/${question.id}`} className={styles.row}>
              <span className={styles.rowNumber}>{numbers.get(question.id)}</span>
              <span>
                <span className={styles.rowMain}>{question.text}</span>
                {question.origin === 'suggested' && <span className={styles.origin}>{t('courses.fromSlides')}</span>}
                {question.origin === 'own' && <span className={styles.origin}>{t('courses.own')}</span>}
              </span>
              <span className={cx(styles.rowSide, TONES[stateTone(question.state)])}>
                <span className={cx(sheet.sample, sheet[boxOf(question.state)], question.state === 'part' && sheet.part)} aria-hidden="true" />
                {t(`courses.states.${question.state}`)}
              </span>
              <ChevronRight className={styles.rowArrow} aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  ));
}
