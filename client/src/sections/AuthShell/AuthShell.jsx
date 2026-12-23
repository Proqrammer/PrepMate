import { BookOpen, GraduationCap, Target } from 'lucide-react';
import { cx } from '@/utils/cx';
import { useT } from '@/i18n';
import styles from './AuthShell.module.scss';

const POINTS = [
  [BookOpen, 'landing.features.learn.title'],
  [GraduationCap, 'landing.features.practise.title'],
  [Target, 'landing.features.track.title'],
];

/**
 * Login, registration and password pages: the form, and from lg up a picture beside it with a title and three
 * words. Whoever logs in does not want to read more: what PrepMate does is told on the home page.
 * `icon` and `tone` (ok | bad) show the result of a link above the title.
 */
export function AuthShell({ title, subtitle, icon: Icon, tone, children, footer }) {
  const t = useT();
  return (
    <div className={styles.page}>
      <div className={styles.book} data-subject="1">
        <aside className={styles.cover}>
          <div className={styles.view}>
            <div className={styles.panel}>
              <p className={styles.panelTitle}>{t('landing.inside.title')}</p>
              <ul className={styles.points} role="list">
                {POINTS.map(([PointIcon, key]) => (
                  <li key={key}>
                    <PointIcon aria-hidden="true" />
                    {t(key)}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </aside>

        <div className={styles.main}>
          <div className={styles.head}>
            {Icon && (
              <span className={cx(styles.result, styles[tone])} aria-hidden="true">
                <Icon />
              </span>
            )}
            <h1 className={styles.title}>{title}</h1>
            {subtitle && <p className={styles.subtitle}>{subtitle}</p>}
          </div>
          {children}
          {footer && <div className={styles.footer}>{footer}</div>}
        </div>
      </div>
    </div>
  );
}
