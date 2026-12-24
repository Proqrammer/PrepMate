import { Link, NavLink, matchPath, useLocation } from 'react-router-dom';
import { BookOpen, LogOut, PenLine, ShieldCheck, UserRound, Users } from 'lucide-react';
import { Glider } from '@/components/Glider/Glider';
import { Logo } from '@/components/Logo/Logo';
import { SubjectNav } from '@/sections/SubjectNav/SubjectNav';
import { useAuth } from '@/hooks/useAuth';
import { useLogout } from '@/hooks/useLogout';
import { useSubjects } from '@/hooks/useSubjects';
import { cx } from '@/utils/cx';
import { useT } from '@/i18n';
import styles from './Sidebar.module.scss';

function initials(name = '') {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('');
}

/** Side menu from lg up: the pages of the app, then the open subject (or all subjects), then the account. */
export function Sidebar() {
  const t = useT();
  const { user } = useAuth();
  const logout = useLogout();
  const { pathname } = useLocation();
  const { data: subjects = [], colourOf } = useSubjects();
  const openId = matchPath('/subjects/:subjectId/*', pathname)?.params.subjectId;
  const open = subjects.find((subject) => subject.id === openId);
  const visibleSubjects = subjects.filter((subject) => !subject.archived || subject.id === openId);

  const pages = [
    { to: '/today', icon: PenLine, label: t('header.dailyQuestions') },
    { to: '/dashboard', icon: BookOpen, label: t('header.subjects'), inside: Boolean(openId) },
    { to: '/groups', icon: Users, label: t('header.groups') },
    ...(user?.role === 'admin' ? [{ to: '/admin', icon: ShieldCheck, label: t('header.adminPanel') }] : []),
  ];

  return (
    <aside className={styles.sidebar}>
      <Link to="/" className={styles.brand} aria-label={t('header.home')}>
        <Logo />
      </Link>

      <div className={styles.scroll}>
        <nav aria-label={t('header.main')} className={styles.main}>
          <Glider on="[aria-current='page']" watch={pathname} />
          <ul role="list" className={styles.pages}>
            {pages.map(({ to, icon: Icon, label, inside }) => (
              <li key={to}>
                <NavLink to={to} data-tip={label} className={({ isActive }) => cx(styles.link, isActive && styles.active, inside && styles.inside)}>
                  <Icon aria-hidden="true" />
                  <span className={styles.text}>{label}</span>
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>

        <div className={cx(styles.subjects, open && styles.hasOpen)}>
          {open && (
            <div className={styles.open}>
              <SubjectNav subject={open} colour={colourOf(open.id)} />
            </div>
          )}
          {visibleSubjects.length > 0 && (
            <nav className={styles.list} aria-label={t('dashboard.title')}>
              <Glider on="[aria-current]" watch={openId} />
              <h2 className={styles.heading}>{t('dashboard.title')}</h2>
              <ul role="list">
                {visibleSubjects.map((subject) => (
                  <li key={subject.id} data-subject={colourOf(subject.id)}>
                    <Link
                      to={`/subjects/${subject.id}`}
                      data-tip={subject.name}
                      className={styles.subject}
                      aria-current={subject.id === openId ? 'true' : undefined}
                    >
                      <span className={styles.cover} aria-hidden="true">
                        {subject.name.trim().charAt(0).toUpperCase()}
                      </span>
                      <span className={cx(styles.text, styles.subjectName)}>{subject.name}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          )}
        </div>
      </div>

      <div className={styles.account}>
        <NavLink to="/account" className={({ isActive }) => cx(styles.user, isActive && styles.active)} aria-label={user?.name ? `${user.name}, ${t('header.accountSettings')}` : t('header.accountSettings')}>
          <span className={styles.avatar} aria-hidden="true">
            {initials(user?.name) || <UserRound />}
          </span>
          <span className={cx(styles.text, styles.userName)}>{user?.name}</span>
        </NavLink>
        <button type="button" className={styles.logout} onClick={logout} data-tip={t('header.logOut')} aria-label={t('header.logOut')}>
          <LogOut aria-hidden="true" />
        </button>
      </div>
    </aside>
  );
}
