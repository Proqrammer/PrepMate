import { useLayoutEffect, useRef } from 'react';

const STAGGER_MS = 90;

/**
 * Elements with a `data-reveal` attribute inside the returned ref appear as they are scrolled into view
 * (styles: pages/Landing/Landing.module.scss). They are visible by default and only hidden from here, so
 * nothing stays invisible without IntersectionObserver, with reduced motion, or after a re-render.
 */
export function useScrollReveal() {
  const ref = useRef(null);

  useLayoutEffect(() => {
    const root = ref.current;
    if (!root || !('IntersectionObserver' in window) || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;

    const waiting = [...root.querySelectorAll('[data-reveal]')].filter((node) => node.getBoundingClientRect().top > window.innerHeight * 0.9);
    const observer = new IntersectionObserver(
      (entries) => {
        // Elements that arrive together follow each other; one that arrives alone starts at once.
        entries
          .filter((entry) => entry.isIntersecting)
          .forEach(({ target }, index) => {
            target.style.setProperty('--reveal-delay', `${Math.min(index, 6) * STAGGER_MS}ms`);
            target.dataset.revealState = 'in';
            observer.unobserve(target);
          });
      },
      { rootMargin: '0px 0px -10% 0px' },
    );
    waiting.forEach((node) => {
      node.dataset.revealState = 'wait';
      observer.observe(node);
    });

    return () => {
      observer.disconnect();
      waiting.forEach((node) => delete node.dataset.revealState);
    };
  }, []);

  return ref;
}
