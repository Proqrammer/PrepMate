import { Suspense } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { Header } from '@/components/Header/Header';
import { Footer } from '@/components/Footer/Footer';
import { AccountNotices } from '@/components/AccountNotices/AccountNotices';
import { PageLoader } from '@/components/Spinner/Spinner';
import { ErrorBoundary } from '@/components/ErrorBoundary/ErrorBoundary';
import { useT } from '@/i18n';
import styles from './AppLayout.module.scss';

export function AppLayout() {
  const t = useT();
  const { pathname } = useLocation();
  return (
    <>
      <a href="#main" className={styles.skip}>
        {t('common.skipToContent')}
      </a>
      <Header variant="app" />
      <main id="main" className={styles.main} tabIndex={-1}>
        <div className={styles.container}>
          <AccountNotices /> {/* R3-B: confirm email / terms notice */}
          <ErrorBoundary resetKey={pathname}>
            <Suspense fallback={<PageLoader />}>
              <Outlet />
            </Suspense>
          </ErrorBoundary>
        </div>
      </main>
      <Footer />
    </>
  );
}
