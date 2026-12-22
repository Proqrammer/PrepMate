import { useEffect, useRef } from 'react';

/**
 * Ref for the h1. When `key` changes (next question, next step) the page goes to the top and the heading gets
 * the focus, so a screen reader reads the new content. The first content of a page is left alone unless `atOnce`.
 */
export function useHeadingFocus(key, atOnce = false) {
  const heading = useRef(null);
  const last = useRef(atOnce ? null : key);
  useEffect(() => {
    if (last.current === key) return;
    last.current = key;
    window.scrollTo({ top: 0, behavior: 'instant' });
    heading.current?.focus({ preventScroll: true });
  }, [key]);
  return heading;
}
