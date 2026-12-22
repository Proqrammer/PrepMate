import { Link } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';
import { Logo } from '@/components/Logo/Logo';
import { ThemeToggle } from '@/components/ThemeToggle/ThemeToggle';
import { useAuth } from '@/hooks/useAuth';
import { useT } from '@/i18n';
import styles from './Footer.module.scss';

/** `compact`: one quiet line under the pages of the app, which has its menu at the side. */
export function Footer({ compact = false }) {
  const t = useT();
  const { status } = useAuth();
  const signedIn = status === 'authenticated';

  if (compact) {
    return (
      <footer className={styles.compact}>
        <div className={styles.compactInner}>
          <p>{t('footer.check')}</p>
          <div className={styles.compactEnd}>
            <Link to="/privacy">{t('common.privacyPolicy')}</Link>
            <Link to="/terms">{t('common.termsOfUse')}</Link>
            <ThemeToggle compact />
          </div>
        </div>
      </footer>
    );
  }

  const columns = [
    {
      id: 'explore',
      name: t('footer.explore'),
      links: [
        ['/', t('header.homePage')],
        ['/#how-it-works', t('landing.how.eyebrow')],
        ['/#features', t('landing.features.eyebrow')],
        ['/#faq', t('landing.faq.eyebrow')],
      ],
    },
    {
      id: 'study',
      name: t('footer.study'),
      links: signedIn
        ? [
            ['/dashboard', t('header.subjects')],
            ['/search', t('header.search')],
            ['/groups', t('header.groups')],
            ['/account', t('common.accountPage')],
          ]
        : [
            ['/login', t('header.logIn')],
            ['/register', t('landing.cta.createAccount')],
          ],
    },
    {
      id: 'legal',
      name: t('footer.legal'),
      links: [
        ['/privacy', t('common.privacyPolicy')],
        ['/terms', t('common.termsOfUse')],
      ],
    },
  ];

  return (
    <footer className={styles.footer}>
      <div className={styles.inner}>
        <div className={styles.top}>
          <div className={styles.about}>
            <Link to="/" className={styles.brand} aria-label={t('header.home')}>
              <Logo inverted />
            </Link>
            <p className={styles.tagline}>{t('footer.tagline')}</p>
          </div>

          {columns.map(({ id, name, links }) => (
            <nav key={id} className={styles.column} aria-labelledby={`footer-${id}`}>
              <h2 id={`footer-${id}`} className={styles.heading}>
                {name}
              </h2>
              <ul role="list">
                {links.map(([to, label]) => (
                  <li key={to}>
                    <Link to={to}>{label}</Link>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>

        <p className={styles.privacy}>
          <ShieldCheck aria-hidden="true" />
          <span>{t('footer.privacyNote')}</span>
        </p>

        <div className={styles.bottom}>
          <p className={styles.year}>{t('footer.copy', { year: String(new Date().getFullYear()) })}</p>
          <p className={styles.check}>{t('footer.check')}</p>
          <ThemeToggle compact className={styles.theme} />
        </div>
      </div>
    </footer>
  );
}
