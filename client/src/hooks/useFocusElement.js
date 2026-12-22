import { useEffect } from 'react';

/**
 * Scrolls the element with `elementId` into view once it appears (content often loads after the
 * page) and flashes it with `data-focused`. Gives up after `timeoutMs`.
 */
export function useFocusElement(elementId, { timeoutMs = 6000 } = {}) {
  useEffect(() => {
    if (!elementId) return undefined;
    let cancelled = false;
    let timer = null;
    const started = Date.now();
    const tryFocus = () => {
      if (cancelled) return;
      const element = document.getElementById(elementId);
      if (element) {
        element.scrollIntoView({ block: 'center', behavior: 'smooth' });
        element.setAttribute('data-focused', 'true');
        timer = setTimeout(() => element.removeAttribute('data-focused'), 2400);
        return;
      }
      if (Date.now() - started < timeoutMs) timer = setTimeout(tryFocus, 150);
    };
    tryFocus();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [elementId, timeoutMs]);
}
