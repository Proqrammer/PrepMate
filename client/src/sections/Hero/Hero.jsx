import { ArrowRight, BadgeCheck, CalendarDays, CircleCheck, FileText } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { useAuth } from '@/hooks/useAuth';
import { Trans, useT } from '@/i18n';
import styles from './Hero.module.scss';

export function Hero() {
  const t = useT();
  const { status } = useAuth();
  const signedIn = status === 'authenticated';

  return (
    <section className={styles.hero} aria-labelledby="hero-title">
      <div className={styles.inner}>
        <div className={styles.copy}>
          <p className={styles.eyebrow}>{t('landing.hero.eyebrow')}</p>
          <h1 id="hero-title" className={styles.title}>
            <Trans k="landing.hero.title" />
          </h1>
          <p className={styles.lead}>
            {t('landing.hero.text')}
          </p>
          <div className={styles.actions}>
            {signedIn ? (
              <Button to="/dashboard" size="lg" iconRight={ArrowRight}>
                {t('common.goToSubjects')}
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
          <p className={styles.free}>
            <BadgeCheck aria-hidden="true" />
            <span>
              <Trans k="landing.hero.free" />
            </span>
          </p>
          <p className={styles.formats}>{t('landing.hero.formats')}</p>
        </div>

        <div className={styles.visual} aria-hidden="true">
          <div className={`${styles.sheet} ${styles.sheetFile}`}>
            <div className={styles.sheetHeader}>
              <FileText />
              <span>{t('landing.hero.sampleFile')}</span>
            </div>
            <div className={styles.lines}>
              <span />
              <span />
              <span />
            </div>
          </div>

          <div className={`${styles.sheet} ${styles.sheetPlan}`}>
            <p className={styles.sheetLabel}>
              <CalendarDays /> {t('subject.tabs.plan')}
            </p>
            <ul className={styles.planList}>
              <li className={styles.planDone}>
                <CircleCheck /> <span>{t('landing.hero.sampleLearn')}</span>
              </li>
              <li className={styles.planDone}>
                <CircleCheck /> <span>{t('landing.hero.sampleReview')}</span>
              </li>
              <li className={styles.planNext}>
                <span className={styles.planDot} /> <span>{t('landing.hero.sampleMock')}</span>
              </li>
            </ul>
          </div>

          <div className={`${styles.sheet} ${styles.sheetScore}`}>
            <p className={styles.sheetLabel}>{t('landing.hero.sampleQuestionLabel')}</p>
            <p className={styles.question}>{t('landing.hero.sampleQuestion')}</p>
            <div className={styles.scoreRow}>
              <span className={styles.score}>
                8<small>/10</small>
              </span>
              <span className={styles.feedback}>{t('landing.hero.sampleFeedback')}</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
