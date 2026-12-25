/**
 * The opening scene of index.html (#splash): it plays once in a tab, while the page loads (`data-opened`, set in index.html, hides it later). When the page is there, the logo of the scene
 * flies to its place on the page. A click or a key ends it at once; with reduced motion and in print there is no scene (CSS).
 */
const FLIGHT_MS = 560;
const LONGEST_WAIT_MS = 4000;
const WORD_AT_MS = 800;
// Pages that are only paper.
const NO_SCENE = /\/(print|cheatsheet)\/?$/;

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Moves a box (top left corner is the origin) onto another one. */
export const flightTo = (from, to) => `translate(${to.left - from.left}px, ${to.top - from.top}px) scale(${to.width / from.width})`;

/** Something to look at: a page, and no loader in its place. */
export function pageIsThere() {
  const root = document.getElementById('root');
  return Boolean(root.querySelector('main, h1')) && !root.querySelector('[data-page-loader]');
}

async function pageShown() {
  const end = performance.now() + LONGEST_WAIT_MS;
  while (!pageIsThere() && performance.now() < end) await wait(50);
}

/** The name comes when its font is there; without the font it stays away. */
async function showWord(splash, disc) {
  await document.fonts.load("700 30px 'Funnel Display Variable'", 'PrepMate');
  const word = splash.querySelector('.word');
  word.style.setProperty('--at', `${Math.max(0, WORD_AT_MS - (disc?.currentTime ?? 0))}ms`);
  word.classList.add('shown');
}

const scenePlayed = (splash) =>
  Promise.all(
    splash
      .getAnimations({ subtree: true })
      .filter((move) => move.effect.getComputedTiming().endTime < LONGEST_WAIT_MS)
      .map((move) => move.finished.catch(() => {})),
  );

export const placeOfLogo = () =>
  [...document.querySelectorAll('#root [data-logo-mark]')].find((logo) => {
    const box = logo.getBoundingClientRect();
    return box.width > 0 && box.top >= 0 && box.bottom <= window.innerHeight;
  });

async function takeAway(splash) {
  const mark = splash.querySelector('.mark');
  const logo = placeOfLogo();
  const ease = 'cubic-bezier(0.62, 0, 0.2, 1)';
  const fade = (element, duration, delay = 0) => element.animate({ opacity: 0 }, { duration, delay, easing: 'ease-out', fill: 'both' });

  splash.style.pointerEvents = 'none';
  splash.dataset.leaving = ''; // the page behind it may begin to move (AuthShell)
  fade(splash.querySelector('.word'), 160);
  for (const sheet of splash.querySelectorAll('.sheet')) fade(sheet, 160);
  fade(splash.querySelector('.ground'), 380, 90);
  if (!logo) {
    await fade(mark, 300).finished;
    return;
  }
  logo.style.opacity = '0';
  try {
    await mark.animate({ transform: flightTo(mark.getBoundingClientRect(), logo.getBoundingClientRect()) }, { duration: FLIGHT_MS, easing: ease, fill: 'forwards' }).finished;
  } finally {
    logo.style.opacity = '';
  }
}

export async function endSplash() {
  const splash = document.getElementById('splash');
  if (!splash) return;
  try {
    if (!splash.getAnimations || NO_SCENE.test(window.location.pathname) || getComputedStyle(splash).display === 'none') return;
    const listeners = new AbortController();
    const skipped = new Promise((resolve) => {
      for (const type of ['pointerdown', 'keydown']) window.addEventListener(type, resolve, { once: true, signal: listeners.signal });
    });
    const [disc] = splash.querySelector('.disc').getAnimations();
    const named = Promise.race([showWord(splash, disc).catch(() => {}), wait(WORD_AT_MS)]);
    await Promise.race([skipped, Promise.all([pageShown(), named.then(() => scenePlayed(splash))])]);
    listeners.abort();
    if (!document.hidden) await takeAway(splash);
  } finally {
    splash.remove();
  }
}
