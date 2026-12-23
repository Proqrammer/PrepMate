import { ArrowLeft } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { WaterLight } from '@/components/WaterLight/WaterLight';
import { useAuth } from '@/hooks/useAuth';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useT } from '@/i18n';
import styles from './NotFound.module.scss';

/** An address that leads nowhere, and the way back. */
export default function NotFound() {
  const t = useT();
  useDocumentTitle(t('notFound.docTitle'));
  const { status } = useAuth();
  const signedIn = status === 'authenticated';
  return (
    <section className={styles.page} aria-labelledby="not-found-title">
      <div className={styles.pool}>
        <WaterLight className={styles.water} />
        <strong aria-hidden="true">404</strong>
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
