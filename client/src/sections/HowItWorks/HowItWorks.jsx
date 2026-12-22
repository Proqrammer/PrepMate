import { BookOpenCheck, CalendarDays, CircleCheck, CloudUpload, FileText, FolderPlus, Sparkles } from 'lucide-react';
import { t, useT } from '@/i18n';
import styles from './HowItWorks.module.scss';

/** Small, decorative pictures of the real screens (hidden from screen readers; the text says the same). */
function SubjectPreview() {
  const t = useT();
  return (
    <>
      <p className={styles.fieldLabel}>{t('subjectForm.name')}</p>
      <p className={styles.field}>{t('landing.how.sampleSubject')}</p>
      <p className={styles.fieldLabel}>{t('subjectForm.examDate')}</p>
      <p className={styles.field}>
        <CalendarDays /> {t('units.days', { count: 21 })}
      </p>
    </>
  );
}

function UploadPreview() {
  const t = useT();
  return (
    <ul className={styles.rows}>
      {[t('landing.hero.sampleFile'), t('landing.how.sampleReading'), t('landing.how.sampleNotes')].map((name) => (
        <li key={name}>
          <FileText /> <span className={styles.rowText}>{name}</span> <CircleCheck className={styles.ok} />
        </li>
      ))}
    </ul>
  );
}

function PackPreview() {
  const t = useT();
  const parts = [
    t('subject.tabs.notes'),
    t('subject.tabs.glossary'),
    t('header.questions'),
    t('subject.tabs.flashcards'),
    t('subject.tabs.plan'),
    t('subject.tabs.mockExams'),
  ];
  return (
    <ul className={styles.chips}>
      {parts.map((name) => (
        <li key={name}>
          <CircleCheck className={styles.ok} /> {name}
        </li>
      ))}
    </ul>
  );
}

function StudyPreview() {
  const t = useT();
  return (
    <>
      <ul className={styles.rows}>
        {[t('landing.how.taskRead'), t('landing.how.taskCards')].map((name) => (
          <li key={name}>
            <CircleCheck className={styles.ok} /> <span className={styles.rowText}>{name}</span>
          </li>
        ))}
      </ul>
      <p className={styles.result}>
        <span>{t('landing.how.mockResult')}</span>
        <strong>
          8<small>/10</small>
        </strong>
      </p>
    </>
  );
}

const STEPS = [
  {
    icon: FolderPlus,
    Preview: SubjectPreview,
    get title() { return t('gettingStarted.steps.subject.title'); },
    get text() { return t('landing.how.subject'); },
  },
  {
    icon: CloudUpload,
    Preview: UploadPreview,
    get title() { return t('gettingStarted.steps.upload.title'); },
    get text() { return t('landing.how.upload'); },
  },
  {
    icon: Sparkles,
    Preview: PackPreview,
    get title() { return t('gettingStarted.steps.generate.title'); },
    get text() { return t('landing.how.build'); },
  },
  {
    icon: BookOpenCheck,
    Preview: StudyPreview,
    get title() { return t('landing.how.studyTitle'); },
    get text() { return t('landing.how.study'); },
  },
];

export function HowItWorks() {
  const t = useT();
  return (
    <section id="how-it-works" className={styles.section} aria-labelledby="how-title">
      <div className={styles.inner}>
        <div className={styles.head} data-reveal="up">
          <p className={styles.eyebrow}>{t('landing.how.eyebrow')}</p>
          <h2 id="how-title" className={styles.title}>
            {t('landing.how.title')}
          </h2>
          <p className={styles.lead}>{t('landing.how.text')}</p>
        </div>
        <ol className={styles.steps}>
          {STEPS.map(({ icon: Icon, Preview, title, text }, index) => (
            <li key={title} className={styles.step} data-reveal="line">
              <span className={styles.number} data-reveal="pop" aria-hidden="true">
                {index + 1}
              </span>
              <div className={styles.body} data-reveal="left">
                <h3 className={styles.stepTitle}>
                  <Icon aria-hidden="true" /> {title}
                </h3>
                <p className={styles.stepText}>{text}</p>
              </div>
              <div className={styles.preview} data-reveal="right" aria-hidden="true">
                <Preview />
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
