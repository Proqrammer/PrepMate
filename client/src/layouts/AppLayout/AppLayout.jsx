import { Suspense } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { Footer } from '@/components/Footer/Footer';
import { AccountNotices } from '@/components/AccountNotices/AccountNotices';
import { CommandPalette } from '@/components/CommandPalette/CommandPalette';
import { PageLoader } from '@/components/Spinner/Spinner';
import { ErrorBoundary } from '@/components/ErrorBoundary/ErrorBoundary';
import { SubjectsProvider } from '@/components/SubjectsProvider/SubjectsProvider';
import { useT } from '@/i18n';
import { BottomNav } from './BottomNav';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';
import styles from './AppLayout.module.scss';

/** Frame of the signed-in app: side menu (bottom menu on phones), search on top, the page. */
export function AppLayout() {
  const t = useT();
  const { pathname } = useLocation();
  return (
    <SubjectsProvider>
      <a href="#main" className={styles.skip}>
        {t('common.skipToContent')}
      </a>
      <div className={styles.shell} data-app-shell>
        <Sidebar />
        <div className={styles.column}>
          <TopBar />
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
          <Footer compact />
        </div>
      </div>
      <BottomNav />
      <CommandPalette />
    </SubjectsProvider>
  );
}
