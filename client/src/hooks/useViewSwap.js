import { useCallback, useLayoutEffect, useRef } from 'react';
import { swapView } from '@/utils/swapView';

const LONGEST_WAIT_MS = 250; // the page stands still until the new content is there

/**
 * Smooth change of the element with `data-swap-area={name}`. `shown`: id of what it shows now.
 * Returns swap(update, direction); direction: 'forward' | 'back' | 'down' | 'up'.
 */
export function useViewSwap(name, shown) {
  const waiting = useRef(null);

  // The router applies a new address a moment later: this runs when the new content is on the page.
  useLayoutEffect(() => {
    waiting.current?.();
    waiting.current = null;
  }, [shown]);

  return useCallback(
    (update, direction) =>
      swapView({
        update,
        direction,
        area: () => document.querySelector(`[data-swap-area="${name}"]`),
        arrived: () => {
          waiting.current?.();
          return new Promise((resolve) => {
            waiting.current = resolve;
            setTimeout(resolve, LONGEST_WAIT_MS);
          });
        },
      }),
    [name],
  );
}
