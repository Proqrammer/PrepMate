import { Link } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';
import { Logo } from '@/components/Logo/Logo';
import { ThemeToggle } from '@/components/ThemeToggle/ThemeToggle';
import { useAuth } from '@/hooks/useAuth';
import { useT } from '@/i18n';
import styles from './Footer.module.scss';

export function Footer() {
  const t = useT();
  const { status } = useAuth();
  const signedIn = status === 'authenticated';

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
            <p>{t('footer.tagline')}</p>
            <p className={styles.privacy}>
              <ShieldCheck aria-hidden="true" />
              <span>{t('footer.privacyNote')}</span>
            </p>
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

        <div className={styles.bottom}>
          <div className={styles.copy}>
            <p>{t('footer.copy', { year: String(new Date().getFullYear()) })}</p>
            <p>{t('footer.check')}</p>
          </div>
          <ThemeToggle compact className={styles.theme} />
        </div>
      </div>
    </footer>
  );
}
