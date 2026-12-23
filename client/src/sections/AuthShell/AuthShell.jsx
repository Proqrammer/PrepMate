import { BookOpen, GraduationCap, ShieldCheck, Target } from 'lucide-react';
import { cx } from '@/utils/cx';
import { t, useT } from '@/i18n';
import styles from './AuthShell.module.scss';

const POINTS = [
  { icon: BookOpen, get title() { return t('landing.features.learn.title'); }, get text() { return t('landing.features.learn.text'); } },
  { icon: GraduationCap, get title() { return t('landing.features.practise.title'); }, get text() { return t('landing.features.practise.text'); } },
  { icon: Target, get title() { return t('landing.features.track.title'); }, get text() { return t('landing.features.track.text'); } },
];

/**
 * Login, registration and password pages. The form is the page; from lg up clear sheets on the water next to
 * it say what PrepMate does, spread over the height of the form. `icon` and `tone` (ok | bad) show the result
 * of a link above the title.
 */
export function AuthShell({ title, subtitle, icon: Icon, tone, children, footer }) {
  const t = useT();
  return (
    <div className={styles.page}>
      <div className={styles.book} data-subject="1">
        <aside className={styles.cover}>
          <div className={styles.intro}>
            <p className={styles.coverTitle}>{t('landing.inside.title')}</p>
            <p className={styles.coverText}>{t('landing.inside.text')}</p>
          </div>
          <ul className={styles.points} role="list">
            {POINTS.map(({ icon: PointIcon, title: name, text }) => (
              <li key={name}>
                <div className={styles.point}>
                  <span className={styles.pointIcon}>
                    <PointIcon aria-hidden="true" />
                  </span>
                  <div>
                    <p className={styles.pointTitle}>{name}</p>
                    <p>{text}</p>
                  </div>
                </div>
              </li>
            ))}
          </ul>
          <div className={styles.private}>
            <p>
              <ShieldCheck aria-hidden="true" />
              {t('landing.privacy.title')}
            </p>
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
