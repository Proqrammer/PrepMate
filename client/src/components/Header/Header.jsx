import { Link, NavLink, useNavigate } from 'react-router-dom';
import { BookOpen, House, LogOut, ShieldCheck, UserRound, Users } from 'lucide-react';
import { Search } from 'lucide-react';
import { LanguageSelect } from '@/components/LanguageSelect/LanguageSelect';
import { SearchBox } from '@/components/SearchBox/SearchBox';
import { PomodoroTimer } from '@/components/PomodoroTimer/PomodoroTimer';
import { Logo } from '@/components/Logo/Logo';
import { Button } from '@/components/Button/Button';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import { cx } from '@/utils/cx';
import { useT } from '@/i18n';
import styles from './Header.module.scss';

function initials(name = '') {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('');
}

/** variant: 'public' (landing, auth pages) | 'app' (signed-in area) */
export function Header({ variant = 'public' }) {
  const t = useT();
  const { user, status, logout } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const signedIn = status === 'authenticated';

  const handleLogout = async () => {
    try {
      await logout();
    } catch {
      // The local session is cleared even if the server call fails.
    }
    toast.info(t('header.loggedOut'));
    navigate('/', { replace: true });
  };

  return (
    <header className={cx(styles.header, variant === 'app' && styles.app)}>
      <div className={styles.inner}>
        <Link to="/" className={styles.brand} aria-label={t('header.home')}>
          <Logo />
        </Link>

        {variant === 'app' && signedIn && <SearchBox className={styles.search} />}

        {variant === 'app' && signedIn ? (
          <nav className={styles.nav} aria-label={t('header.main')}>
            <PomodoroTimer />
            <Link to="/" className={cx(styles.navLink, styles.homeLink)} title={t('header.homePage')}>
              <House aria-hidden="true" />
              <span className="visually-hidden">{t('header.homePage')}</span>
            </Link>
            <NavLink to="/search" className={({ isActive }) => cx(styles.navLink, styles.searchLink, isActive && styles.active)} aria-label={t('header.search')}>
              <Search aria-hidden="true" />
            </NavLink>
            <NavLink to="/dashboard" className={({ isActive }) => cx(styles.navLink, isActive && styles.active)}>
              <BookOpen aria-hidden="true" />
              <span className={styles.navText}>{t('header.subjects')}</span>
            </NavLink>
            {/* W3 (#13): study groups */}
            <NavLink to="/groups" className={({ isActive }) => cx(styles.navLink, isActive && styles.active)}>
              <Users aria-hidden="true" />
              <span className={styles.navText}>{t('header.groups')}</span>
            </NavLink>
            {/* W3 (#14): admin panel, admins only (the server checks too) */}
            {user?.role === 'admin' && (
              <NavLink to="/admin" className={({ isActive }) => cx(styles.navLink, isActive && styles.active)} aria-label={t('header.adminPanel')}>
                <ShieldCheck aria-hidden="true" />
                <span className={styles.adminText}>{t('header.admin')}</span>
              </NavLink>
            )}
            <NavLink
              to="/account"
              className={({ isActive }) => cx(styles.navLink, styles.account, isActive && styles.active)}
              aria-label={t('header.accountSettings')}
            >
              <span className={styles.avatar} aria-hidden="true">
                {initials(user?.name) || <UserRound />}
              </span>
              <span className={styles.userName}>{user?.name}</span>
            </NavLink>
            <Button variant="ghost" size="sm" icon={LogOut} onClick={handleLogout} className={styles.logout}>
              <span className={styles.logoutText}>{t('header.logOut')}</span>
            </Button>
          </nav>
        ) : (
          <nav className={styles.nav} aria-label={t('header.main')}>
            <Link to="/#how-it-works" className={cx(styles.navLink, styles.sectionLink)}>
              {t('landing.how.eyebrow')}
            </Link>
            <Link to="/#features" className={cx(styles.navLink, styles.sectionLink)}>
              {t('landing.features.eyebrow')}
            </Link>
            <Link to="/#faq" className={cx(styles.navLink, styles.sectionLink)}>
              {t('landing.faq.eyebrow')}
            </Link>
            <LanguageSelect short />
            {signedIn ? (
              <Button to="/dashboard" size="sm">
                {t('header.openDashboard')}
              </Button>
            ) : (
              <>
                <NavLink to="/login" className={({ isActive }) => cx(styles.navLink, isActive && styles.active)}>
                  {t('header.logIn')}
                </NavLink>
                <Button to="/register" size="sm" variant="primary">
                  {t('header.getStarted')}
                </Button>
              </>
            )}
          </nav>
        )}
      </div>
    </header>
  );
}
