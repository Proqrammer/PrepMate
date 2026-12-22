import { Suspense } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { Header } from '@/components/Header/Header';
import { Footer } from '@/components/Footer/Footer';
import { PageLoader } from '@/components/Spinner/Spinner';
import { ErrorBoundary } from '@/components/ErrorBoundary/ErrorBoundary';
import { useT } from '@/i18n';
import styles from './PublicLayout.module.scss';

export function PublicLayout() {
  const t = useT();
  const { pathname } = useLocation();
  return (
    <>
      <a href="#main" className={styles.skip}>
        {t('common.skipToContent')}
      </a>
      <Header variant="public" />
      <main id="main" className={styles.main} tabIndex={-1}>
        <ErrorBoundary resetKey={pathname}>
          <Suspense fallback={<PageLoader />}>
            <Outlet />
          </Suspense>
        </ErrorBoundary>
      </main>
      <Footer />
    </>
  );
}
