import { Compass } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { useAuth } from '@/hooks/useAuth';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useT } from '@/i18n';
import styles from './NotFound.module.scss';

export default function NotFound() {
  const t = useT();
  useDocumentTitle(t('notFound.docTitle'));
  const { status } = useAuth();
  const signedIn = status === 'authenticated';
  return (
    <section className={styles.page} aria-labelledby="not-found-title">
      <p className={styles.code} aria-hidden="true">
        404
      </p>
      <Compass className={styles.icon} aria-hidden="true" />
      <h1 id="not-found-title" className={styles.title}>
        {t('notFound.title')}
      </h1>
      <p className={styles.text}>{t('notFound.text')}</p>
      <Button to={signedIn ? '/dashboard' : '/'}>{signedIn ? t('common.goToSubjects') : t('notFound.home')}</Button>
    </section>
  );
}
