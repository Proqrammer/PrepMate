import { Link } from 'react-router-dom';
import { ChevronRight, FolderPlus, ListPlus, Upload } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { useSubjects } from '@/hooks/useSubjects';
import { useT } from '@/i18n';
import styles from './Today.module.scss';

/** Nothing to answer yet: one clear first step. `courses`: those without questions (may be empty). */
export function FirstStep({ courses }) {
  const t = useT();
  const subjects = useSubjects();
  if (courses.length > 1) {
    return (
      <section className={styles.first}>
        <div className={styles.text}>
          <h2 className={styles.title}>{t('recall.first.severalTitle')}</h2>
          <p>{t('recall.first.severalText')}</p>
        </div>
        <ul role="list" className={styles.courses}>
          {courses.map((course) => (
            <li key={course.id} data-subject={subjects?.colourOf(course.id) ?? 1}>
              <Link to={`/subjects/${course.id}/questions`}>
                <span className={styles.spine} aria-hidden="true" />
                <span>{course.name}</span>
                <ChevronRight aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      </section>
    );
  }

  const [course] = courses;
  let step = { title: t('recall.first.title'), text: t('recall.first.text'), action: t('recall.first.addCourse'), to: '/setup', icon: FolderPlus };
  if (course) {
    step = course.hasMaterials
      ? { text: t('recall.first.chooseText'), action: t('recall.first.choose'), to: `/subjects/${course.id}/questions`, icon: ListPlus }
      : { text: t('recall.first.filesText'), action: t('recall.first.addFiles'), to: `/setup?subject=${course.id}`, icon: Upload };
    step.title = t('recall.first.noQuestions', { course: course.name });
  }
  return (
    <section className={styles.first}>
      <span className={styles.boxes} aria-hidden="true">
        {[1, 2, 3].map((number) => (
          <span key={number}>{number}</span>
        ))}
      </span>
      <div className={styles.text}>
        <h2 className={styles.title}>{step.title}</h2>
        <p>{step.text}</p>
      </div>
      <Button size="lg" to={step.to} icon={step.icon}>
        {step.action}
      </Button>
    </section>
  );
}
