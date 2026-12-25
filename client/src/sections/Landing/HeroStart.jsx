import { useState } from 'react';
import { ArrowLeft, PenLine } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { StartFile } from '@/sections/StartFile/StartFile';
import { TryQuestion } from '@/sections/TryQuestion/TryQuestion';
import { useT } from '@/i18n';
import styles from './Landing.module.scss';

/** The panel on the water: begin with your own file; a sample question for those who have none at hand. */
export function HeroStart() {
  const t = useT();
  const [sample, setSample] = useState(false);
  if (sample) {
    return (
      <div className={styles.sample}>
        <TryQuestion />
        <Button variant="secondary" size="sm" icon={ArrowLeft} onClick={() => setSample(false)}>
          {t('start.ownFile')}
        </Button>
      </div>
    );
  }
  return (
    <section className={styles.startPanel} aria-labelledby="start-title">
      <h2 id="start-title" className={styles.startTitle}>
        {t('start.title')}
      </h2>
      <p className={styles.startText}>{t('start.after')}</p>
      <StartFile />
      <Button variant="ghost" icon={PenLine} onClick={() => setSample(true)}>
        {t('start.sample')}
      </Button>
    </section>
  );
}
