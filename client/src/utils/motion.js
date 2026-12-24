/** How long something that leaves is still seen: $duration-exit in styles/_variables.scss. */
export const EXIT_MS = 160;

export function prefersReducedMotion() {
  return typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
}
