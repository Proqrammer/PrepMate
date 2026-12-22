import { BookA, BookOpen, CalendarDays, ChartNoAxesColumn, FileSearch, GraduationCap, Languages, Layers, ListChecks, Network, ScrollText, Target } from 'lucide-react';
import { t, useT } from '@/i18n';
import styles from './Features.module.scss';

/** The features in the order a student uses them: learn, practise, stay on track. */
const GROUPS = [
  {
    id: 'learn',
    icon: BookOpen,
    get title() { return t('landing.features.learn.title'); },
    get text() { return t('landing.features.learn.text'); },
    items: [
      { icon: BookOpen, get title() { return t('subject.tabs.notes'); }, get text() { return t('landing.features.notes'); } },
      { icon: BookA, get title() { return t('subject.tabs.glossary'); }, get text() { return t('landing.features.glossary'); } },
      { icon: Network, get title() { return t('subject.tabs.conceptMap'); }, get text() { return t('landing.features.map'); } },
      { icon: ScrollText, get title() { return t('subject.cheatSheet'); }, get text() { return t('landing.features.sheet'); } },
    ],
  },
  {
    id: 'practise',
    icon: GraduationCap,
    get title() { return t('landing.features.practise.title'); },
    get text() { return t('landing.features.practise.text'); },
    items: [
      { icon: ListChecks, get title() { return t('header.questions'); }, get text() { return t('landing.features.questions'); } },
      { icon: Layers, get title() { return t('subject.tabs.flashcards'); }, get text() { return t('landing.features.flashcards'); } },
      { icon: GraduationCap, get title() { return t('subject.tabs.mockExams'); }, get text() { return t('landing.features.mocks'); } },
    ],
  },
  {
    id: 'track',
    icon: Target,
    get title() { return t('landing.features.track.title'); },
    get text() { return t('landing.features.track.text'); },
    items: [
      { icon: CalendarDays, get title() { return t('subject.tabs.plan'); }, get text() { return t('landing.features.plan'); } },
      { icon: ChartNoAxesColumn, get title() { return t('subject.tabs.progress'); }, get text() { return t('landing.features.progress'); } },
      { icon: Target, get title() { return t('prefs.sections.goal'); }, get text() { return t('landing.features.goal'); } },
    ],
  },
];

const PROMISES = [
  { icon: FileSearch, get title() { return t('landing.features.honest.title'); }, get text() { return t('landing.features.honest.text'); } },
  { icon: Languages, get title() { return t('landing.features.language.title'); }, get text() { return t('landing.features.language.text'); } },
];

export function Features() {
  const t = useT();
  return (
    <section id="features" className={styles.section} aria-labelledby="features-title">
      <div className={styles.inner}>
        <div className={styles.head} data-reveal="up">
          <p className={styles.eyebrow}>{t('landing.features.eyebrow')}</p>
          <h2 id="features-title" className={styles.title}>
            {t('landing.features.title')}
          </h2>
          <p className={styles.lead}>{t('landing.features.text')}</p>
        </div>

        <div className={styles.groups}>
          {GROUPS.map(({ id, icon: GroupIcon, title, text, items }) => (
            <article key={id} className={styles.group} data-reveal="up">
              <header className={styles.groupHead}>
                <span className={styles.groupIcon} aria-hidden="true">
                  <GroupIcon />
                </span>
                <h3 className={styles.groupTitle}>{title}</h3>
                <p className={styles.groupText}>{text}</p>
              </header>
              <ul className={styles.items} role="list">
                {items.map(({ icon: Icon, title: name, text: detail }) => (
                  <li key={name}>
                    <Icon aria-hidden="true" />
                    <div>
                      <h4 className={styles.itemTitle}>{name}</h4>
                      <p className={styles.itemText}>{detail}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </article>
          ))}
        </div>

        <ul className={styles.promises} role="list">
          {PROMISES.map(({ icon: Icon, title, text }) => (
            <li key={title} data-reveal="up">
              <Icon aria-hidden="true" />
              <div>
                <h3 className={styles.itemTitle}>{title}</h3>
                <p className={styles.itemText}>{text}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
