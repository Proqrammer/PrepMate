const GAP = 8;
const EDGE = 8;

/** Place of the words: in the middle below the button, above it when there is no room, always inside the window. */
export function placeTip(target, tip, view) {
  const below = target.bottom + GAP + tip.height <= view.height - EDGE;
  const left = target.left + target.width / 2 - tip.width / 2;
  return {
    left: Math.round(Math.max(EDGE, Math.min(left, view.width - tip.width - EDGE))),
    top: Math.round(below ? target.bottom + GAP : Math.max(EDGE, target.top - GAP - tip.height)),
  };
}
