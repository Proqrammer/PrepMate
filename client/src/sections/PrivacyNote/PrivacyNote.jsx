import { EyeOff, ShieldCheck, Trash2 } from 'lucide-react';
import { t, useT } from '@/i18n';
import styles from './PrivacyNote.module.scss';

const POINTS = [
  {
    icon: Trash2,
    get title() { return t('landing.privacy.files.title'); },
    get text() { return t('landing.privacy.files.text'); },
  },
  {
    icon: EyeOff,
    get title() { return t('landing.privacy.private.title'); },
    get text() { return t('landing.privacy.private.text'); },
  },
  {
    icon: ShieldCheck,
    get title() { return t('landing.privacy.control.title'); },
    get text() { return t('landing.privacy.control.text'); },
  },
];

export function PrivacyNote() {
  const t = useT();
  return (
    <section className={styles.section} aria-labelledby="privacy-title">
      <div className={styles.inner}>
        <div className={styles.head} data-reveal="left">
          <p className={styles.eyebrow}>{t('footer.privacy')}</p>
          <h2 id="privacy-title" className={styles.title}>
            {t('landing.privacy.title')}
          </h2>
          <p className={styles.lead}>
            {t('landing.privacy.note')}
          </p>
        </div>
        <ul className={styles.points} role="list">
          {POINTS.map(({ icon: Icon, title, text }) => (
            <li key={title} className={styles.point} data-reveal="right">
              <Icon className={styles.icon} aria-hidden="true" />
              <div>
                <h3 className={styles.pointTitle}>{title}</h3>
                <p className={styles.pointText}>{text}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
