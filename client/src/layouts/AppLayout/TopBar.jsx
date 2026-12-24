import { Link, NavLink } from 'react-router-dom';
import { LogOut, ShieldCheck } from 'lucide-react';
import { Logo } from '@/components/Logo/Logo';
import { PomodoroTimer } from '@/components/PomodoroTimer/PomodoroTimer';
import { SearchBox } from '@/components/SearchBox/SearchBox';
import { useAuth } from '@/hooks/useAuth';
import { useLogout } from '@/hooks/useLogout';
import { useT } from '@/i18n';
import styles from './TopBar.module.scss';

/** Search and focus timer; on phones and tablets also the logo and what does not fit in the bottom menu. */
export function TopBar() {
  const t = useT();
  const { user } = useAuth();
  const logout = useLogout();

  return (
    <header className={styles.bar}>
      <div className={styles.inner}>
        <Link to="/" className={styles.brand} aria-label={t('header.home')}>
          <Logo />
        </Link>
        <SearchBox className={styles.search} />
        <div className={styles.tools}>
          <PomodoroTimer />
          {user?.role === 'admin' && (
            <NavLink to="/admin" className={styles.icon} data-tip={t('header.adminPanel')} aria-label={t('header.adminPanel')}>
              <ShieldCheck aria-hidden="true" />
            </NavLink>
          )}
          <button type="button" className={styles.icon} onClick={logout} data-tip={t('header.logOut')} aria-label={t('header.logOut')}>
            <LogOut aria-hidden="true" />
          </button>
        </div>
      </div>
    </header>
  );
}
