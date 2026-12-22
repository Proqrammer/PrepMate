import { Link, NavLink } from 'react-router-dom';
import { LanguageSelect } from '@/components/LanguageSelect/LanguageSelect';
import { Logo } from '@/components/Logo/Logo';
import { Button } from '@/components/Button/Button';
import { useAuth } from '@/hooks/useAuth';
import { cx } from '@/utils/cx';
import { useT } from '@/i18n';
import styles from './Header.module.scss';

/** Header of the public pages: home, log in, legal texts. The app has its own frame (layouts/AppLayout). */
export function Header() {
  const t = useT();
  const { status } = useAuth();
  const signedIn = status === 'authenticated';

  return (
    <header className={styles.header}>
      <div className={styles.inner}>
        <Link to="/" className={styles.brand} aria-label={t('header.home')}>
          <Logo />
        </Link>

        <nav className={styles.nav} aria-label={t('header.main')}>
          <div className={styles.sections}>
            <Link to="/#how-it-works" className={styles.navLink}>
              {t('landing.how.eyebrow')}
            </Link>
            <Link to="/#features" className={styles.navLink}>
              {t('landing.features.eyebrow')}
            </Link>
            <Link to="/#faq" className={styles.navLink}>
              {t('landing.faq.eyebrow')}
            </Link>
          </div>
          <LanguageSelect short />
          {signedIn ? (
            <Button to="/dashboard" className={styles.button}>
              {t('header.openDashboard')}
            </Button>
          ) : (
            <>
              <NavLink to="/login" className={({ isActive }) => cx(styles.navLink, isActive && styles.active)}>
                {t('header.logIn')}
              </NavLink>
              <Button to="/register" className={styles.button}>
                {t('header.getStarted')}
              </Button>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}
