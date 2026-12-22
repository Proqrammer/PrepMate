import { ArrowLeft } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { useAuth } from '@/hooks/useAuth';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useT } from '@/i18n';
import styles from './NotFound.module.scss';

/** A notebook that is not on the shelf, and the way back. */
export default function NotFound() {
  const t = useT();
  useDocumentTitle(t('notFound.docTitle'));
  const { status } = useAuth();
  const signedIn = status === 'authenticated';
  return (
    <section className={styles.page} aria-labelledby="not-found-title">
      <div className={styles.shelf} aria-hidden="true">
        <span data-subject="2" />
        <span data-subject="4" />
        <span data-subject="5" />
        <strong>404</strong>
        <span data-subject="3" />
        <span data-subject="1" />
      </div>
      <div className={styles.text}>
        <h1 id="not-found-title" className={styles.title}>
          {t('notFound.title')}
        </h1>
        <p>{t('notFound.text')}</p>
      </div>
      <Button to={signedIn ? '/dashboard' : '/'} size="lg" icon={ArrowLeft}>
        {signedIn ? t('common.goToSubjects') : t('notFound.home')}
      </Button>
    </section>
  );
}
