import { BookOpen, GraduationCap, ShieldCheck, Target } from 'lucide-react';
import { t, useT } from '@/i18n';
import styles from './AuthShell.module.scss';

const POINTS = [
  { icon: BookOpen, get title() { return t('landing.features.learn.title'); }, get text() { return t('landing.features.learn.text'); } },
  { icon: GraduationCap, get title() { return t('landing.features.practise.title'); }, get text() { return t('landing.features.practise.text'); } },
  { icon: Target, get title() { return t('landing.features.track.title'); }, get text() { return t('landing.features.track.text'); } },
];

/** Login, registration and password pages: the form, and from lg up a panel that says what PrepMate does. */
export function AuthShell({ title, subtitle, children, footer }) {
  const t = useT();
  return (
    <div className={styles.page}>
      <div className={styles.frame}>
        <div className={styles.main}>
          <div className={styles.head}>
            <h1 className={styles.title}>{title}</h1>
            {subtitle && <p className={styles.subtitle}>{subtitle}</p>}
          </div>
          {children}
          {footer && <div className={styles.footer}>{footer}</div>}
        </div>
        <aside className={styles.aside}>
          <p className={styles.asideTitle}>{t('landing.features.title')}</p>
          <ul className={styles.points} role="list">
            {POINTS.map(({ icon: Icon, title: name, text }) => (
              <li key={name}>
                <span className={styles.pointIcon} aria-hidden="true">
                  <Icon />
                </span>
                <div>
                  <p className={styles.pointTitle}>{name}</p>
                  <p>{text}</p>
                </div>
              </li>
            ))}
          </ul>
          <p className={styles.private}>
            <ShieldCheck aria-hidden="true" />
            {t('landing.privacy.title')}
          </p>
        </aside>
      </div>
    </div>
  );
}
