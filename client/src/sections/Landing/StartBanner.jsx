import { ArrowRight } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { WaterLight } from '@/components/WaterLight/WaterLight';
import { useAuth } from '@/hooks/useAuth';
import { useT } from '@/i18n';
import styles from './Landing.module.scss';

/** The last word, on a clear panel over moving water. */
export function StartBanner() {
  const t = useT();
  const signedIn = useAuth().status === 'authenticated';
  return (
    <section className={styles.startSection} aria-labelledby="start-title">
      <div className={styles.startCard} data-reveal="up" data-subject="1">
        <WaterLight className={styles.startWater} />
        <div className={styles.startText}>
          <h2 id="start-title" className={styles.title}>
            {t('landing.cta.title')}
          </h2>
          <p className={styles.lead}>{t('landing.cta.text')}</p>
          <Button to={signedIn ? '/setup' : '/register'} size="lg" iconRight={ArrowRight}>
            {signedIn ? t('dailyQuestions.setup') : t('landing.cta.createAccount')}
          </Button>
        </div>
      </div>
    </section>
  );
}
