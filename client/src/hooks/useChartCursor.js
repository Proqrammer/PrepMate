import { useState } from 'react';
import { stepTo } from '@/utils/chart';

/**
 * Which value of a chart is being looked at: with the mouse, a finger (it stays until the next tap) or the arrow keys.
 * `find(event)` gives the index under the pointer, or null. Spread `cursor` on the plot.
 */
export function useChartCursor({ count, rows = 1, find }) {
  const [active, setActive] = useState(null);
  const follow = (event) => setActive(find(event));
  const cursor = {
    tabIndex: 0,
    role: 'group',
    onPointerMove: follow,
    onPointerDown: follow,
    onPointerLeave: (event) => event.pointerType === 'mouse' && setActive(null),
    onBlur: () => setActive(null),
    onKeyDown: (event) => {
      if (event.key === 'Escape' && active !== null) {
        event.stopPropagation();
        setActive(null);
        return;
      }
      const next = stepTo(event.key, active, count, rows);
      if (next === null) return;
      event.preventDefault();
      setActive(next);
    },
  };
  return { active: active !== null && active < count ? active : null, cursor };
}
