import { ArrowRight, BadgeCheck, FileText, Languages } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { WaterLight } from '@/components/WaterLight/WaterLight';
import { TryQuestion } from '@/sections/TryQuestion/TryQuestion';
import { useAuth } from '@/hooks/useAuth';
import { Trans, useT } from '@/i18n';
import styles from './Landing.module.scss';

/** What the app does on the left, on plain paper; one question to answer on a clear panel over the water, on the right. */
export function HeroTry() {
  const t = useT();
  const signedIn = useAuth().status === 'authenticated';
  const facts = [
    [BadgeCheck, t('landing.hero.free')],
    [FileText, t('landing.hero.formats')],
    [Languages, t('landing.hero.languages')],
  ];
  return (
    <section className={styles.hero} aria-labelledby="hero-title">
      <div className={styles.heroInner}>
        <div className={styles.copy}>
          <h1 id="hero-title" className={styles.heroTitle}>
            <Trans k="landing.hero.title" />
          </h1>
          <p className={styles.heroText}>{t('landing.hero.text')}</p>
          <div className={styles.actions}>
            {signedIn ? (
              <Button to="/today" size="lg" iconRight={ArrowRight}>
                {t('header.dailyQuestions')}
              </Button>
            ) : (
              <>
                <Button to="/register" size="lg" iconRight={ArrowRight}>
                  {t('landing.cta.createAccount')}
                </Button>
                <Button to="/login" size="lg" variant="secondary">
                  {t('header.logIn')}
                </Button>
              </>
            )}
          </div>
          <ul className={styles.facts} role="list">
            {facts.map(([Icon, text]) => (
              <li key={text}>
                <Icon aria-hidden="true" />
                {text}
              </li>
            ))}
          </ul>
        </div>
        <div className={styles.stack}>
          <WaterLight className={styles.pool} />
          <TryQuestion />
        </div>
      </div>
    </section>
  );
}
