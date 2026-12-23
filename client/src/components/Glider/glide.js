/** The way of the pill from one button to another. Boxes: { left, top, right, bottom } inside the host. */
export const GLIDE_MS = 400;
const STEPS = 18;

// The front edge leaves first, the back edge follows: the pill stretches on the way and closes up again.
const front = (t) => 1 - (1 - t) ** 4;
const back = (t) => (1 - (1 - t) ** 2.4) * t ** 0.35;
const mix = (from, to, share) => from + (to - from) * share;

/** Where the pill is after a share (0-1) of the way. */
export function boxAt(from, to, share) {
  const t = Math.min(1, Math.max(0, share));
  // To another line and another column at once: it keeps its shape.
  const slanted = Math.abs(to.left - from.left) > 2 && Math.abs(to.top - from.top) > 2;
  const [lead, follow] = slanted ? [front(t), front(t)] : [front(t), back(t)];
  const right = to.left > from.left;
  const down = to.top > from.top;
  return {
    left: mix(from.left, to.left, right ? follow : lead),
    right: mix(from.right, to.right, right ? lead : follow),
    top: mix(from.top, to.top, down ? follow : lead),
    bottom: mix(from.bottom, to.bottom, down ? lead : follow),
  };
}

const px = (value) => `${Math.round(value * 100) / 100}px`;

/** The box as a clip of a layer that fills the host: no layout, and the round ends are never distorted. */
export const clipOf = (box, { width, height, radius }) =>
  `inset(${px(box.top)} ${px(width - box.right)} ${px(height - box.bottom)} ${px(box.left)} round ${radius})`;

export const glideFrames = (from, to, host) =>
  Array.from({ length: STEPS + 1 }, (_, step) => ({ clipPath: clipOf(boxAt(from, to, step / STEPS), host) }));

export const sameBox = (a, b) => ['left', 'top', 'right', 'bottom'].every((side) => Math.abs(a[side] - b[side]) < 0.5);
