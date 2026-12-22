import { useEffect, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';

/**
 * R3-B: reads `?token=` of an email link (reset password, verify email). The token is moved out of the address bar into the
 * history state right away (not left in the URL, the browser history or a shared screenshot).
 */
export function useLinkToken() {
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const [token] = useState(() => searchParams.get('token') || location.state?.token || '');
  useEffect(() => {
    if (searchParams.get('token')) navigate(location.pathname, { replace: true, state: { ...location.state, token } });
  }, [searchParams, location.pathname, location.state, navigate, token]);
  return token;
}
