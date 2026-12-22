import { NavLink, useLocation } from 'react-router-dom';
import { BookOpen, PenLine, Search, UserRound, Users } from 'lucide-react';
import { cx } from '@/utils/cx';
import { useT } from '@/i18n';
import styles from './BottomNav.module.scss';

/** Main menu on phones and tablets, in reach of the thumb. */
export function BottomNav() {
  const t = useT();
  const { pathname } = useLocation();
  const pages = [
    { to: '/today', icon: PenLine, label: t('common.today') },
    { to: '/dashboard', icon: BookOpen, label: t('header.subjects'), also: pathname.startsWith('/subjects/') },
    { to: '/search', icon: Search, label: t('header.search') },
    { to: '/groups', icon: Users, label: t('header.groups') },
    { to: '/account', icon: UserRound, label: t('common.accountPage') },
  ];
  return (
    <nav className={styles.nav} aria-label={t('header.main')}>
      <ul role="list">
        {pages.map(({ to, icon: Icon, label, also }) => (
          <li key={to}>
            <NavLink to={to} className={({ isActive }) => cx(styles.link, (isActive || also) && styles.active)}>
              <span className={styles.icon}>
                <Icon aria-hidden="true" />
              </span>
              <span className={styles.label}>{label}</span>
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
