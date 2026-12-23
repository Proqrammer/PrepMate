import { prefersReducedMotion } from './motion';

/** Movement of a part of the page that is replaced by another; styles: "A part of the page changes" in global.scss. */
const NAME = 'pm-swap';
const ENTER = { duration: 320, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' };
const FROM = { forward: '36px 0', back: '-36px 0', down: '0 28px', up: '0 -28px' };

let latest = 0;
let named = null;

function nameOnly(element) {
  if (named && named !== element) named.style.viewTransitionName = '';
  named = element;
  if (element) element.style.viewTransitionName = NAME;
}

/** Forward when the new choice comes later in the row. */
export const directionOf = (ids, from, to, [next, previous] = ['forward', 'back']) => (ids.indexOf(to) >= ids.indexOf(from) ? next : previous);

/**
 * Replaces the content of an area: the old one leaves and the new one arrives from the side of the pressed button.
 * `update` changes the state, `arrived()` returns a promise for the moment the new content is on the page.
 */
export function swapView({ update, area, direction = 'forward', arrived }) {
  const before = area();
  const still = !before || prefersReducedMotion();
  // Started from far down the page (side menu): the new content is read from its beginning.
  const jump = Boolean(before) && before.getBoundingClientRect().top < 0;

  const change = async () => {
    const ready = arrived();
    update();
    await ready;
    const after = area();
    if (!after) return null;
    if (jump) after.scrollIntoView({ block: 'start', behavior: 'instant' });
    // They arrive with the area, without an opening of their own (TabPanel).
    if (!still) for (const child of after.children) child.dataset.swapped = '';
    return after;
  };

  if (still) {
    change();
    return;
  }
  // Older browsers; and windows, because the picture of the page would lie above them.
  if (!document.startViewTransition || before.closest('dialog')) {
    change().then((after) => after?.animate?.([{ opacity: 0, translate: FROM[direction] }, { opacity: 1, translate: '0 0' }], ENTER));
    return;
  }

  const root = document.documentElement;
  const turn = ++latest;
  root.dataset.swap = direction;
  root.toggleAttribute('data-swap-jump', jump);
  nameOnly(before);
  const transition = document.startViewTransition(async () => nameOnly(await change()));
  // A quick second click ends the first movement: not an error.
  transition.ready.catch(() => {});
  transition.finished
    .catch(() => {})
    .then(() => {
      if (turn !== latest) return;
      nameOnly(null);
      delete root.dataset.swap;
      root.removeAttribute('data-swap-jump');
    });
}
