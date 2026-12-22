import { Link } from 'react-router-dom';
import { Printer } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useHashScroll } from '@/hooks/useHashScroll';
import { formatLegalDate } from './legalMeta';
import { Trans, useLanguage, useT } from '@/i18n';
import styles from './Legal.module.scss';

/**
 * R3-B: layout of /privacy and /terms: title, "Last updated", contents, sections (`sections` =
 * [{ id, title, body }]), print button. Uses theme tokens; prints light on A4.
 */
export function LegalPage({ title, intro, sections, site, other }) {
  const t = useT();
  useDocumentTitle(title);
  useHashScroll();
  const language = useLanguage();
  return (
    <div className={styles.page}>
      <article className={styles.doc} aria-labelledby="legal-title">
        <header className={styles.head}>
          <p className={styles.eyebrow}>PrepMate</p>
          <h1 id="legal-title" className={styles.title}>
            {title}
          </h1>
          <p className={styles.updated}>
            <Trans k="legal.page.updated" values={{ date: <time dateTime={site.legal.lastUpdated}>{formatLegalDate(site.legal.lastUpdated)}</time> }} />
          </p>
          <div className={styles.intro}>{intro}</div>
          {language !== 'en' && <p className={styles.status}>{t('legal.page.translation')}</p>}
          <div className={styles.tools}>
            <Button variant="secondary" size="sm" icon={Printer} onClick={() => window.print()}>
              {t('legal.page.print')}
            </Button>
            <Link to={other.to} className={styles.otherLink}>
              {other.label}
            </Link>
          </div>
        </header>

        <nav className={styles.toc} aria-labelledby="legal-toc">
          <h2 id="legal-toc" className={styles.tocTitle}>
            {t('legal.page.contents')}
          </h2>
          <ol>
            {sections.map((section) => (
              <li key={section.id}>
                <a href={`#${section.id}`}>{section.title}</a>
              </li>
            ))}
          </ol>
        </nav>

        {sections.map((section, index) => (
          <section key={section.id} id={section.id} className={styles.section} aria-labelledby={`${section.id}-h`}>
            <h2 id={`${section.id}-h`} className={styles.sectionTitle}>
              <span className={styles.number}>{index + 1}.</span> {section.title}
            </h2>
            <div className={styles.body}>{section.body}</div>
          </section>
        ))}

        <footer className={styles.end}>
          <p>
            <Trans k="legal.page.questions" values={{ name: site.operator.name, email: site.operator.email }} components={{ mail: <a href={`mailto:${site.operator.email}`} /> }} />
          </p>
        </footer>
      </article>
    </div>
  );
}
