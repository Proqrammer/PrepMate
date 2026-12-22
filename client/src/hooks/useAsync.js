import { useCallback, useEffect, useState } from 'react';
import { isCancelError } from '@/utils/errors';

/**
 * Load data with `fetcher(signal)`. Pass a stable fetcher (useCallback); a new fetcher
 * identity triggers a new request. Previous data stays visible while reloading.
 *
 * Returns { data, error, loading, initialLoading, reload, setData }.
 */
export function useFetch(fetcher, { enabled = true } = {}) {
  const [token, setToken] = useState(0);
  const [result, setResult] = useState({ fetcher: null, token: -1, data: undefined, error: null });

  useEffect(() => {
    if (!enabled) return undefined;
    const controller = new AbortController();
    fetcher(controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) setResult({ fetcher, token, data, error: null });
      },
      (error) => {
        if (controller.signal.aborted || isCancelError(error)) return;
        setResult((previous) => ({
          fetcher,
          token,
          data: previous.fetcher === fetcher ? previous.data : undefined,
          error,
        }));
      },
    );
    return () => controller.abort();
  }, [fetcher, token, enabled]);

  const reload = useCallback(() => setToken((value) => value + 1), []);

  const setData = useCallback((updater) => {
    setResult((previous) => ({
      ...previous,
      data: typeof updater === 'function' ? updater(previous.data) : updater,
    }));
  }, []);

  const sameSource = result.fetcher === fetcher;
  const settled = sameSource && result.token === token;
  const data = sameSource ? result.data : undefined;
  const loading = enabled && !settled;

  return {
    data,
    error: settled ? result.error : null,
    loading,
    initialLoading: loading && data === undefined,
    reload,
    setData,
  };
}

/**
 * Wrap an async action (submit, delete, ...) and track whether it is pending.
 * The returned `run` rethrows so callers can handle errors themselves.
 */
export function useAsyncAction(action) {
  const [pending, setPending] = useState(false);

  const run = useCallback(
    async (...args) => {
      setPending(true);
      try {
        return await action(...args);
      } finally {
        setPending(false);
      }
    },
    [action],
  );

  return { run, pending };
}
