import { ArrowRight, BookOpenCheck, CloudUpload, FolderPlus, Plus } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { t, useT } from '@/i18n';
import styles from './GettingStarted.module.scss';

const STEPS = [
  { icon: FolderPlus, get title() { return t('gettingStarted.steps.subject.title'); }, get text() { return t('gettingStarted.steps.subject.text'); } },
  { icon: CloudUpload, get title() { return t('gettingStarted.steps.upload.title'); }, get text() { return t('gettingStarted.steps.upload.text'); } },
  { icon: BookOpenCheck, get title() { return t('gettingStarted.steps.generate.title'); }, get text() { return t('gettingStarted.steps.generate.text'); } },
];

/** Empty state for new users explaining the three steps. */
export function GettingStarted({ name, onCreate }) {
  const t = useT();
  return (
    <section className={styles.wrap} aria-labelledby="getting-started-title">
      <div className={styles.head}>
        <h2 id="getting-started-title" className={styles.title}>
          {name ? t('gettingStarted.welcomeName', { name }) : t('gettingStarted.welcome')}
        </h2>
        <p className={styles.text}>{t('gettingStarted.intro')}</p>
      </div>
      <ol className={styles.steps}>
        {STEPS.map(({ icon: Icon, title, text }, index) => (
          <li key={title} className={styles.step}>
            <span className={styles.index} aria-hidden="true">
              {index + 1}
            </span>
            <div>
              <h3 className={styles.stepTitle}>
                <Icon aria-hidden="true" />
                {title}
              </h3>
              <p className={styles.stepText}>{text}</p>
            </div>
          </li>
        ))}
      </ol>
      <div className={styles.actions}>
        <Button to="/setup" variant="accent" size="lg" iconRight={ArrowRight}>
          {t('gettingStarted.guidedSetup')}
        </Button>
        <Button variant="secondary" size="lg" icon={Plus} onClick={onCreate}>
          {t('gettingStarted.createFirst')}
        </Button>
      </div>
    </section>
  );
}
