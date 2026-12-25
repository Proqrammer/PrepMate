import { SlideScene } from '@/components/SlideScene/SlideScene';
import { useAuth } from '@/hooks/useAuth';
import { useT } from '@/i18n';
import { StartFile } from './StartFile';
import styles from './StartFile.module.scss';

/** A student without a subject: a greeting and one thing to do. */
export function FirstFile() {
  const t = useT();
  const { user } = useAuth();
  const name = user?.name?.split(' ')[0];
  return (
    <section className={styles.first} aria-labelledby="first-file-title">
      <SlideScene place="panel" moves />
      <div className={styles.panel}>
        <h2 id="first-file-title" className={styles.title}>
          {name ? t('start.welcomeName', { name }) : t('start.welcome')}
        </h2>
        <p className={styles.text}>{t('start.after')}</p>
        <StartFile />
      </div>
    </section>
  );
}
