import { useEffect, useRef } from 'react';
import { placeTip } from './placeTip';
import styles from './Tooltip.module.scss';

const WAIT_MS = 350;
const LEAVE_MS = 90; // time to move the pointer onto the words

/** The words already stand on the button (the full side menu). */
const written = (target, text) => [...target.querySelectorAll('span')].some((part) => part.offsetWidth > 1 && part.textContent.trim() === text);

/**
 * The name of a button that has only an icon: write `data-tip="…"` on the button, next to its aria-label.
 * One element for the whole app, in the top layer, for the mouse and the keyboard; Escape closes it.
 * It repeats a name that screen readers already know, so it is hidden from them.
 */
export function TooltipHost() {
  const ref = useRef(null);

  useEffect(() => {
    const tip = ref.current;
    if (!tip.showPopover) return undefined;
    let target = null;
    let timer = 0;

    const hide = () => {
      window.clearTimeout(timer);
      target = null;
      if (tip.matches(':popover-open')) tip.hidePopover();
    };
    const show = () => {
      if (!target?.isConnected || target.getAttribute('aria-expanded') === 'true') return;
      tip.textContent = target.dataset.tip;
      tip.showPopover();
      const place = placeTip(target.getBoundingClientRect(), { width: tip.offsetWidth, height: tip.offsetHeight }, { width: document.documentElement.clientWidth, height: window.innerHeight });
      tip.style.left = `${place.left}px`;
      tip.style.top = `${place.top}px`;
    };
    const point = (next, wait) => {
      if (next === target) return window.clearTimeout(timer);
      const open = tip.matches(':popover-open');
      hide();
      if (written(next, next.dataset.tip)) return undefined;
      target = next;
      timer = window.setTimeout(show, open ? 0 : wait);
      return undefined;
    };

    const over = (event) => {
      if (event.pointerType === 'touch') return;
      if (tip.contains(event.target)) return window.clearTimeout(timer);
      const next = event.target.closest?.('[data-tip]');
      if (next) return point(next, WAIT_MS);
      if (target) {
        window.clearTimeout(timer);
        timer = window.setTimeout(hide, LEAVE_MS);
      }
      return undefined;
    };
    const focus = (event) => {
      const next = event.target.closest?.('[data-tip]');
      if (next && next.matches(':focus-visible')) point(next, 0);
      else hide();
    };
    const key = (event) => {
      if (event.key === 'Escape' || event.key === 'Enter' || event.key === ' ') hide();
    };

    const events = [
      ['pointerover', over],
      ['pointerdown', hide],
      ['focusin', focus],
      ['focusout', hide],
      ['keydown', key],
      ['scroll', hide],
    ];
    const options = { capture: true, passive: true };
    for (const [name, handler] of events) document.addEventListener(name, handler, options);
    return () => {
      hide();
      for (const [name, handler] of events) document.removeEventListener(name, handler, options);
    };
  }, []);

  return <div ref={ref} popover="manual" className={styles.tip} aria-hidden="true" />;
}
