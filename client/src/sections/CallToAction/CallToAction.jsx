import { ArrowRight } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { useAuth } from '@/hooks/useAuth';
import { useT } from '@/i18n';
import styles from './CallToAction.module.scss';

export function CallToAction() {
  const t = useT();
  const { status } = useAuth();
  const signedIn = status === 'authenticated';
  return (
    <section className={styles.section} aria-labelledby="cta-title">
      <div className={styles.inner} data-reveal="up">
        <h2 id="cta-title" className={styles.title}>
          {t('landing.cta.title')}
        </h2>
        <p className={styles.text}>{t('landing.cta.text')}</p>
        <Button to={signedIn ? '/dashboard' : '/register'} size="lg" variant="accent" iconRight={ArrowRight}>
          {signedIn ? t('common.goToSubjects') : t('landing.cta.createAccount')}
        </Button>
      </div>
    </section>
  );
}
