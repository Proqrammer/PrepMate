import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AuthContext } from './AuthContext';
import { bumpSessionEpoch, hasSessionHint, refreshSession, setCacheScope, setSessionListeners } from '@/services/api';
import * as authService from '@/services/auth.service';
import { clearImages } from '@/hooks/usePageImage';
import { disablePush } from '@/pwa/push';
import { clearOfflineData, forgetUserData, readOfflineProfile, rememberOfflineProfile } from '@/pwa/offlineData';

const isNetworkError = (error) => Boolean(error?.isAxiosError && !error.response);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [status, setStatus] = useState('loading');
  // True after the user logs out or deletes the account (vs. an expired session), so protected
  // routes send them home instead of to /login with a "return to" page.
  const [signedOut, setSignedOut] = useState(false);

  useEffect(() => {
    setSessionListeners({
      onRefresh: (nextUser) => {
        if (nextUser) setUser(nextUser);
      },
      onExpired: () => {
        bumpSessionEpoch();
        // The session is gone (expired, revoked or the account was disabled): drop the cached API data
        // too, as on logout. Per-user browser state (queued focus sessions, timer) is kept for a re-login.
        clearOfflineData(null);
        setUser(null);
        setStatus('anonymous');
      },
    });

    let active = true;
    authService
      .restoreSession()
      .then((restored) => {
        if (!active) return;
        setUser(restored);
        setStatus('authenticated');
      })
      .catch((error) => {
        if (!active) return;
        // W2-B (PWA): offline with a saved session → open the app read-only from the offline cache;
        // the real session is restored as soon as the network is back (see the 'online' effect).
        const offlineProfile = isNetworkError(error) && hasSessionHint() ? readOfflineProfile() : null;
        setUser(offlineProfile ? { ...offlineProfile, offline: true } : null);
        setStatus(offlineProfile ? 'authenticated' : 'anonymous');
      });

    return () => {
      active = false;
      setSessionListeners({});
    };
  }, []);

  // W2-B (PWA): per-user offline cache scope + offline profile; other users' cached data is removed.
  const userId = user?.id ?? null;
  const userOffline = Boolean(user?.offline);
  const userIdRef = useRef(null);
  // Set during render (idempotent): children fire their first GETs in effects that run before ours.
  setCacheScope(userId);
  useEffect(() => {
    userIdRef.current = userId;
    if (userId && !userOffline) {
      rememberOfflineProfile(user);
      clearOfflineData(userId);
    }
  }, [user, userId, userOffline]);

  useEffect(() => {
    if (!userOffline) return undefined;
    const reconnect = () => refreshSession().catch(() => {});
    window.addEventListener('online', reconnect);
    if (navigator.onLine) reconnect();
    return () => window.removeEventListener('online', reconnect);
  }, [userOffline]);

  // `enter(change)`: how the page goes over into the app (utils/enterApp.js); PublicOnlyRoute then opens the page behind the login.
  const signIn = useCallback(async (request, enter = (change) => change()) => {
    bumpSessionEpoch();
    const nextUser = await request();
    await enter(() => {
      setSignedOut(false);
      setUser(nextUser);
      setStatus('authenticated');
    });
    return nextUser;
  }, []);
  const login = useCallback((credentials, enter) => signIn(() => authService.login(credentials), enter), [signIn]);
  const register = useCallback((payload, enter) => signIn(() => authService.register(payload), enter), [signIn]);

  const logout = useCallback(async () => {
    try {
      await disablePush(); // needs the session
      await authService.logout();
    } finally {
      bumpSessionEpoch();
      await forgetUserData(userIdRef.current); // W2-B: offline caches + per-user browser state
      clearImages();
      setSignedOut(true);
      setUser(null);
      setStatus('anonymous');
    }
  }, []);

  const updateUser = useCallback(async (changes) => {
    const nextUser = await authService.updateMe(changes);
    setUser(nextUser);
    return nextUser;
  }, []);

  // R3-B: after email verification / email change / accepting the terms.
  const reloadUser = useCallback(async () => {
    const nextUser = await authService.getMe();
    setUser(nextUser);
    return nextUser;
  }, []);
  const replaceUser = useCallback((nextUser) => {
    if (nextUser) setUser(nextUser);
  }, []);

  const deleteAccount = useCallback(async (password) => {
    await authService.deleteAccount(password);
    bumpSessionEpoch();
    await disablePush({ tellServer: false }); // the server has deleted everything
    await forgetUserData(userIdRef.current); // W2-B
    clearImages();
    setSignedOut(true);
    setUser(null);
    setStatus('anonymous');
  }, []);

  const value = useMemo(
    () => ({ user, status, signedOut, login, register, logout, updateUser, deleteAccount, reloadUser, replaceUser }),
    [user, status, signedOut, login, register, logout, updateUser, deleteAccount, reloadUser, replaceUser],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
