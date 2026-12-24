import { useLayoutEffect, useRef } from 'react';
import { cx } from '@/utils/cx';
import { prefersReducedMotion } from '@/utils/motion';
import { GLIDE_MS, boxAt, clipOf, glideFrames, sameBox } from './glide';
import styles from './Glider.module.scss';

/** Place of an element inside the host, also while a parent is scaled (an opening window). */
function boxIn(host, target) {
  const outer = host.getBoundingClientRect();
  const inner = target.getBoundingClientRect();
  const scale = outer.width / host.offsetWidth || 1;
  const left = (inner.left - outer.left) / scale - host.clientLeft;
  const top = (inner.top - outer.top) / scale - host.clientTop;
  return { left, top, right: left + inner.width / scale, bottom: top + inner.height / scale };
}

/**
 * The pill behind the chosen one of several buttons. It slides to the next choice instead of jumping.
 * Put it into the element around the buttons (`@include glider-host`); the buttons themselves get no background when chosen.
 * `on`: CSS selector of the chosen button; `watch`: changes with the choice.
 */
export function Glider({ on, watch, className }) {
  const ref = useRef(null);
  const last = useRef(null);

  useLayoutEffect(() => {
    const layer = ref.current;
    const pill = layer.firstElementChild;
    const host = layer.parentElement;

    const place = (mayMove) => {
      const target = host.querySelector(on);
      const before = last.current;
      if (!target || !target.offsetWidth) {
        layer.dataset.shown = 'false';
        last.current = null;
        return;
      }
      const box = boxIn(host, target);
      const size = { width: host.clientWidth, height: host.clientHeight, radius: getComputedStyle(target).borderTopLeftRadius };
      const clip = clipOf(box, size);
      if (before && before.target === target && sameBox(before.box, box) && before.clip === clip) return;

      // A click on the way: go on from where the pill is now.
      const share = before?.move?.playState === 'running' ? before.move.currentTime / GLIDE_MS : 1;
      const from = before && (share < 1 ? boxAt(before.from, before.box, share) : before.box);
      before?.move?.cancel();
      pill.style.clipPath = clip;
      layer.dataset.shown = 'true';
      const moves = mayMove && before && before.target !== target && host.contains(before.target) && !prefersReducedMotion() && pill.animate;
      const move = moves ? pill.animate(glideFrames(from, box, size), { duration: GLIDE_MS }) : null;
      last.current = { target, box, clip, from, move };
    };

    place(true);
    // Measured while the buttons were still arriving: look again when they stand still.
    const settle = () => place(false);
    host.addEventListener('animationend', settle);
    let observer;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(settle);
      observer.observe(host);
      for (const child of host.children) if (child !== layer) observer.observe(child);
      // The button itself: its words can become wider when the font arrives.
      if (last.current) observer.observe(last.current.target);
    }
    return () => {
      host.removeEventListener('animationend', settle);
      observer?.disconnect();
    };
  }, [on, watch]);

  return (
    <span ref={ref} className={cx(styles.layer, className)} data-shown="false" aria-hidden="true">
      <span className={styles.pill} />
    </span>
  );
}
