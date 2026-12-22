import { BookA, BookOpen, CalendarDays, ChartNoAxesColumn, GraduationCap, Headphones, Layers, ListChecks, MessageCircleQuestion, Network, ScrollText, Target } from 'lucide-react';
import { cx } from '@/utils/cx';
import { useT } from '@/i18n';
import styles from './Landing.module.scss';

/** Every other tool in three notebooks: understand, practise, keep the plan. */
export function Toolbox() {
  const t = useT();
  const books = [
    {
      id: 'learn',
      colour: 1,
      tools: [
        [BookOpen, t('subject.tabs.notes'), t('landing.features.notes')],
        [Headphones, t('landing.features.listenTitle'), t('landing.features.listen')],
        [MessageCircleQuestion, t('landing.features.chatTitle'), t('landing.features.chat')],
        [BookA, t('subject.tabs.glossary'), t('landing.features.glossary')],
        [Network, t('subject.tabs.conceptMap'), t('landing.features.map')],
        [ScrollText, t('subject.cheatSheet'), t('landing.features.sheet')],
      ],
    },
    {
      id: 'practise',
      colour: 3,
      tools: [
        [ListChecks, t('header.questions'), t('landing.features.questions')],
        [Layers, t('subject.tabs.flashcards'), t('landing.features.flashcards')],
        [GraduationCap, t('subject.tabs.mockExams'), t('landing.features.mocks')],
      ],
    },
    {
      id: 'track',
      colour: 2,
      tools: [
        [CalendarDays, t('subject.tabs.plan'), t('landing.features.plan')],
        [ChartNoAxesColumn, t('subject.tabs.progress'), t('landing.features.progress')],
        [Target, t('prefs.sections.goal'), t('landing.features.goal')],
      ],
    },
  ];
  return (
    <section id="features" className={styles.section} aria-labelledby="features-title">
      <div className={styles.inner}>
        <header className={styles.head} data-reveal="up">
          <h2 id="features-title" className={styles.title}>
            {t('landing.features.title')}
          </h2>
          <p className={styles.lead}>{t('landing.features.text')}</p>
        </header>
        <div className={styles.books}>
          {books.map(({ id, colour, tools }) => (
            <article key={id} className={cx(styles.book, id === 'learn' && styles.wide)} data-subject={colour} data-reveal="up">
              <header className={styles.bookCover}>
                <h3>{t(`landing.features.${id}.title`)}</h3>
                <p>{t(`landing.features.${id}.text`)}</p>
              </header>
              <ul role="list" className={styles.tools}>
                {tools.map(([Icon, title, text]) => (
                  <li key={title}>
                    <Icon aria-hidden="true" />
                    <h4>{title}</h4>
                    <p>{text}</p>
                  </li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
