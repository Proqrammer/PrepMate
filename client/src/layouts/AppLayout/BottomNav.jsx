import { Link, useLocation } from 'react-router-dom';
import { BookOpen, PenLine, Search, UserRound, Users } from 'lucide-react';
import { Glider } from '@/components/Glider/Glider';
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
      <Glider on="[aria-current] > span" watch={pathname} />
      <ul role="list">
        {pages.map(({ to, icon: Icon, label, also }) => {
          const here = pathname === to;
          const active = here || also || pathname.startsWith(`${to}/`);
          return (
            <li key={to}>
              <Link to={to} className={cx(styles.link, active && styles.active)} aria-current={here ? 'page' : active ? 'true' : undefined}>
                <span className={styles.icon}>
                  <Icon aria-hidden="true" />
                </span>
                <span className={styles.label}>{label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
