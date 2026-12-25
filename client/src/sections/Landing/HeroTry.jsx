import { ArrowRight, BadgeCheck, FileText, Languages } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { WaterLight } from '@/components/WaterLight/WaterLight';
import { useAuth } from '@/hooks/useAuth';
import { Trans, useT } from '@/i18n';
import { HeroStart } from './HeroStart';
import styles from './Landing.module.scss';

/** What the app does on the left, on plain paper; the first file on a clear panel over the water, on the right. */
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
          {/* Signed out, the file is the one thing to do; login and sign-up are in the menu above. */}
          {signedIn && (
            <div className={styles.actions}>
              <Button to="/today" size="lg" iconRight={ArrowRight}>
                {t('header.dailyQuestions')}
              </Button>
            </div>
          )}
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
          <HeroStart />
        </div>
      </div>
    </section>
  );
}
