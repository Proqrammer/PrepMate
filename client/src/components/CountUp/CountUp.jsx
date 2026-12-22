import { useEffect, useRef, useState } from 'react';
import { formatNumber } from '@/i18n';

const DURATION_MS = 1200;

const canAnimate = () => !document.hidden && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** A whole number that counts up from 0 when it appears (and from the old value when it changes). */
export function CountUp({ value }) {
  const [shown, setShown] = useState(() => (canAnimate() ? 0 : value));
  const shownRef = useRef(shown);

  useEffect(() => {
    const from = shownRef.current;
    if (from === value) return undefined;
    const animate = canAnimate();
    let frame;
    let start;
    const step = (now) => {
      start ??= now;
      const progress = animate ? Math.min(1, (now - start) / DURATION_MS) : 1;
      const eased = 1 - (1 - progress) ** 3;
      shownRef.current = Math.round(from + (value - from) * eased);
      setShown(shownRef.current);
      if (progress < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [value]);

  // Screen readers get the final number at once.
  return (
    <>
      <span aria-hidden="true">{formatNumber(shown)}</span>
      <span className="visually-hidden">{formatNumber(value)}</span>
    </>
  );
}
