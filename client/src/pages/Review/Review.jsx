import { Link, useNavigate } from 'react-router-dom';
import { X } from 'lucide-react';
import { Logo } from '@/components/Logo/Logo';
import { SubjectsProvider } from '@/components/SubjectsProvider/SubjectsProvider';
import { Button } from '@/components/Button/Button';
import { ReviewSession } from '@/sections/Flashcards/ReviewSession';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useT } from '@/i18n';
import styles from './Review.module.scss';

/** Focused page: one review session with the due cards of every subject mixed. */
export default function Review() {
  const t = useT();
  useDocumentTitle(t('review.title'));
  const navigate = useNavigate();
  return (
    <div className={styles.page}>
      <header className={styles.topbar}>
        <Link to="/dashboard" className={styles.brand} aria-label={t('header.home')}>
          <Logo />
        </Link>
        <p className={styles.label} aria-hidden="true">
          {t('review.eyebrow')}
        </p>
        <Button to="/dashboard" variant="ghost" size="sm" icon={X}>
          {t('common.exit')}
        </Button>
      </header>
      <main id="main" className={styles.main}>
        <h1 className="visually-hidden">{t('review.title')}</h1>
        <SubjectsProvider>
          <ReviewSession showSubject onExit={() => navigate('/dashboard')} exitLabel={t('common.backToSubjects')} />
        </SubjectsProvider>
      </main>
    </div>
  );
}
