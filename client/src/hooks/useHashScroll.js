import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

/** Scrolls to `#id` after client-side navigation (e.g. /account#focus-timer). */
export function useHashScroll() {
  const { hash } = useLocation();
  useEffect(() => {
    if (!hash) return undefined;
    const id = window.setTimeout(() => {
      const el = document.getElementById(decodeURIComponent(hash.slice(1)));
      el?.scrollIntoView({ block: 'start' });
    }, 50);
    return () => window.clearTimeout(id);
  }, [hash]);
}
