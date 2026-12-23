import { prefersReducedMotion } from './motion';
import { pageIsThere, placeOfLogo } from './splash';

const NAME = 'pm-logo'; // styles: "From the login into the app" in global.scss
const LONGEST_STILL_MS = 600;
const GROW = { duration: 600, easing: 'cubic-bezier(0.4, 0.1, 0.15, 1)', fill: 'both' };

const after = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const nameOnly = (element, name) => element?.style.setProperty('view-transition-name', name, 'important');

/** The button has become the logo; that the logo still swings a little is no reason to wait. */
function isLogo(mark) {
  const moves = mark
    .closest('[data-busy]')
    .getAnimations({ subtree: true })
    .filter((move) => move instanceof CSSTransition && move.transitionProperty !== 'scale');
  return Promise.race([Promise.allSettled(moves.map((move) => move.finished)), after(400)]);
}

/** The app stands where the login page was. Meanwhile the screen stands still, so not for long. */
function appIsThere(loginPage) {
  return new Promise((resolve) => {
    const look = () => !loginPage.isConnected && pageIsThere() && resolve();
    const observer = new MutationObserver(look);
    observer.observe(document.getElementById('root'), { childList: true, subtree: true });
    look();
    after(LONGEST_STILL_MS).then(resolve).finally(() => observer.disconnect());
  });
}

/**
 * The way from a login page into the app: it opens from the logo that the button has become (sections/AuthShell/AuthSubmit.jsx), as
 * a circle that grows over the login page, while the logo flies to its place in the app. `change` signs the student in; the promise
 * is kept when the app is on the page. Without View Transitions, and with reduced motion, the app is simply there.
 */
export async function enterApp(change) {
  const mark = document.querySelector('[data-busy] [data-enter-mark]');
  if (!mark || !document.startViewTransition || prefersReducedMotion() || document.hidden) {
    change();
    return;
  }
  await isLogo(mark);

  const root = document.documentElement;
  const { left, top, width, height } = mark.getBoundingClientRect();
  const [x, y] = [left + width / 2, top + height / 2];
  const farthest = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
  const circle = (radius) => `circle(${radius}px at ${x}px ${y}px)`;
  let logo;

  root.dataset.entering = '';
  nameOnly(mark, NAME);
  const transition = document.startViewTransition(async () => {
    const page = mark.closest('[data-turn]');
    change();
    await appIsThere(page);
    logo = placeOfLogo();
    nameOnly(logo, NAME);
  });
  transition.ready
    .then(() => root.animate({ clipPath: [circle(width / 2), circle(farthest)] }, { ...GROW, pseudoElement: '::view-transition-new(root)' }))
    .catch(() => {}); // hidden window: no movement
  transition.finished
    .catch(() => {})
    .then(() => {
      logo?.style.removeProperty('view-transition-name');
      delete root.dataset.entering;
    });
  await transition.updateCallbackDone;
}
