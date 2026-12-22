import { BookOpen, PenLine, Users } from 'lucide-react';
import { Logo } from '@/components/Logo/Logo';
import { cx } from '@/utils/cx';
import { formatPercent, useT } from '@/i18n';
import styles from './InsideApp.module.scss';
import page from './Landing.module.scss';

const SUBJECTS = [
  { id: 'biology', colour: 5, topics: 12, questions: 96, ready: 0.74, days: 9 },
  { id: 'economics', colour: 4, topics: 8, questions: 61, ready: 0.42, days: 16 },
  { id: 'history', colour: 3, topics: 10, questions: 78, ready: 0.18, days: 24 },
];

/** What a student sees after logging in: the subjects page of the app, drawn with sample subjects. */
export function InsideApp() {
  const t = useT();
  return (
    <section className={styles.section} aria-labelledby="inside-title">
      <header className={styles.head} data-reveal="up">
        <h2 id="inside-title" className={page.title}>
          {t('landing.inside.title')}
        </h2>
        <p className={page.lead}>{t('landing.inside.text')}</p>
      </header>

      <div className={styles.window} data-reveal="up" aria-hidden="true">
        <div className={styles.screen}>
          <div className={styles.menu}>
            <Logo />
            <ul role="list" className={styles.pages}>
              <li>
                <PenLine />
                {t('header.dailyQuestions')}
              </li>
              <li className={styles.here}>
                <BookOpen />
                {t('header.subjects')}
              </li>
              <li>
                <Users />
                {t('header.groups')}
              </li>
            </ul>
            <ul role="list" className={styles.shelf}>
              {SUBJECTS.map(({ id, colour }) => (
                <li key={id} data-subject={colour}>
                  <span>{t(`landing.inside.${id}`).charAt(0)}</span>
                  {t(`landing.inside.${id}`)}
                </li>
              ))}
            </ul>
          </div>

          <div className={styles.main}>
            <p className={styles.title}>{t('dashboard.title')}</p>
            <div className={styles.today}>
              <span className={styles.boxes}>
                <span className={styles.done}>1</span>
                <span>2</span>
                <span>3</span>
              </span>
              <span className={styles.todayText}>
                <strong>{t('dailyQuestions.title')}</strong>
                <span>{t('dailyQuestions.progress', { course: t('landing.inside.biology'), done: 1, total: 3 })}</span>
              </span>
              <span className={styles.button}>
                <PenLine />
                {t('dailyQuestions.start')}
              </span>
            </div>
            <ul role="list" className={styles.books}>
              {SUBJECTS.map(({ id, colour, topics, questions, ready, days }, index) => (
                <li key={id} data-subject={colour} className={cx(styles.book, index === 2 && styles.third)}>
                  <div className={styles.cover}>
                    <strong>{t(`landing.inside.${id}`)}</strong>
                    <span className={styles.label}>{t('units.days', { count: days })}</span>
                  </div>
                  <div className={styles.pageOne}>
                    <span>
                      {t('units.topics', { count: topics })} · {t('units.questions', { count: questions })}
                    </span>
                    <span className={styles.ready}>
                      {t('progress.readiness.label')}
                      <strong>{formatPercent(ready)}</strong>
                    </span>
                    <span className={styles.bar}>
                      <span style={{ width: `${ready * 100}%` }} />
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}
