import { ArrowRight, BookA, BookOpen, CalendarDays, FileText, GraduationCap, Layers, ListChecks, NotebookPen, Presentation } from 'lucide-react';
import { Logo } from '@/components/Logo/Logo';
import { t, useT } from '@/i18n';
import styles from './Overview.module.scss';

const INPUTS = [
  { icon: Presentation, get name() { return t('landing.overview.slides'); } },
  { icon: FileText, get name() { return t('landing.overview.readings'); } },
  { icon: NotebookPen, get name() { return t('landing.overview.ownNotes'); } },
  { icon: CalendarDays, get name() { return t('subjectForm.examDate'); } },
];

const OUTPUTS = [
  { icon: BookOpen, get name() { return t('subject.tabs.notes'); } },
  { icon: BookA, get name() { return t('subject.tabs.glossary'); } },
  { icon: ListChecks, get name() { return t('header.questions'); } },
  { icon: Layers, get name() { return t('subject.tabs.flashcards'); } },
  { icon: CalendarDays, get name() { return t('subject.tabs.plan'); } },
  { icon: GraduationCap, get name() { return t('subject.tabs.mockExams'); } },
];

/** Landing: what the app is for, as "what you put in → what you get back". */
export function Overview() {
  const t = useT();
  return (
    <section className={styles.section} aria-labelledby="overview-title">
      <div className={styles.inner}>
        <div className={styles.head} data-reveal="up">
          <p className={styles.eyebrow}>{t('landing.overview.eyebrow')}</p>
          <h2 id="overview-title" className={styles.title}>
            {t('landing.overview.title')}
          </h2>
          <p className={styles.lead}>{t('landing.overview.text')}</p>
        </div>

        <div className={styles.flow}>
          <div className={styles.panel} data-reveal="left">
            <h3 className={styles.panelTitle}>{t('landing.overview.inTitle')}</h3>
            <ul className={styles.list} role="list">
              {INPUTS.map(({ icon: Icon, name }) => (
                <li key={name}>
                  <Icon aria-hidden="true" /> <span>{name}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className={styles.engine} data-reveal="pop" aria-hidden="true">
            <ArrowRight />
            <Logo inverted />
            <ArrowRight />
          </div>

          <div className={styles.panel} data-reveal="right">
            <h3 className={styles.panelTitle}>{t('landing.overview.outTitle')}</h3>
            <ul className={`${styles.list} ${styles.outputs}`} role="list">
              {OUTPUTS.map(({ icon: Icon, name }) => (
                <li key={name} data-reveal="pop">
                  <Icon aria-hidden="true" /> <span>{name}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}
