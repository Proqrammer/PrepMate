import { useNavigate } from 'react-router-dom';
import { useAuth } from './useAuth';
import { useToast } from './useToast';
import { useT } from '@/i18n';

/** Signs out, says so and goes to the home page. */
export function useLogout() {
  const t = useT();
  const { logout } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  return async () => {
    try {
      await logout();
    } catch {
      // The local session is cleared even if the server call fails.
    }
    toast.info(t('header.loggedOut'));
    navigate('/', { replace: true });
  };
}
