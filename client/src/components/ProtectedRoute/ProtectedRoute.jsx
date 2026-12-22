import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { PageLoader } from '@/components/Spinner/Spinner';
import { useAuth } from '@/hooks/useAuth';
import { useT } from '@/i18n';

/** Renders child routes only for signed-in users; otherwise redirects to /login keeping the target. */
export function ProtectedRoute({ children }) {
  const t = useT();
  const { status, signedOut } = useAuth();
  const location = useLocation();

  if (status === 'loading') return <PageLoader label={t('app.restoringSession')} fullScreen />;
  if (status !== 'authenticated') {
    // Logged out or deleted the account on purpose: go home, do not remember the page.
    if (signedOut) return <Navigate to="/" replace />;
    return <Navigate to="/login" replace state={{ from: `${location.pathname}${location.search}${location.hash}` }} />;
  }
  return children ?? <Outlet />;
}

/** For login/register: signed-in users go straight to where they were heading. */
export function PublicOnlyRoute({ children }) {
  const t = useT();
  const { status } = useAuth();
  const location = useLocation();

  if (status === 'loading') return <PageLoader label={t('app.restoringSession')} fullScreen />;
  if (status === 'authenticated') {
    return <Navigate to={location.state?.from || '/dashboard'} replace />;
  }
  return children ?? <Outlet />;
}
