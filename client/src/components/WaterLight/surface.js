/**
 * The surface of the water: the wave equation on a coarse grid. Two bodies push the water aside when they move: a ball that hangs
 * on a spring under the pointer, and a raft, a flat thing that lies on the water. Both are round, so that their waves are: straight
 * waves would draw squares. The edges throw the waves back.
 */
export const CELL = 7; // CSS pixels

const STEP = 1 / 120; // seconds
const TRAVEL = 0.62; // speed of the waves: about 330 pixels in a second
const FADE = 0.98; // what a step leaves of their movement
const SMOOTH = 0.1; // the finest waves disappear first
const CALM = 0.001; // nobody sees a lower wave

// Height to colour, for the graphics card. Strong waves are not cut off, they only grow more slowly.
const SLOPE = 9;
const CREST = 15;
const colour = (value) => 128 + (127 * value) / (1 + Math.abs(value));

const GLIDE = 40; // drag of the ball: it dives smoothly
const BOB = 13; // after a click it bobs, and every time sends a ring

/** `edge`: width of its slope in cells; `pull` and `drag`: its spring. */
const body = (edge, pull, drag) => ({ halfWidth: edge, halfHeight: edge, edge, pull, drag, x: 0, y: 0, toX: 0, toY: 0, depth: 0, dive: 0, wanted: 0 });

const moves = (thing) =>
  Math.abs(thing.dive) > 0.01 || Math.abs(thing.wanted - thing.depth) > 0.001 || Math.hypot(thing.toX - thing.x, thing.toY - thing.y) > 0.02;

export function createSurface() {
  const ball = body(7.5, 760, GLIDE);
  const raft = body(6, 460, 9);
  const tilt = { lift: 0, x: 0, y: 0 };
  let cols = 0;
  let rows = 0;
  let height;
  let next;
  let speed;
  let picture; // slope to the right, slope downwards, light of the crest; 128 is flat water
  let highest = 0;
  let unused = 0;

  const heightAt = (x, y) => height[Math.max(0, Math.min(rows - 1, Math.round(y))) * cols + Math.max(0, Math.min(cols - 1, Math.round(x)))];

  /** Pushes the water down where a body is. */
  const press = ({ x, y, halfWidth, halfHeight, edge }, amount) => {
    const slope = Math.min(halfWidth, halfHeight) / edge;
    for (let row = Math.max(1, Math.ceil(y - halfHeight)); row <= Math.min(rows - 2, y + halfHeight); row++) {
      for (let col = Math.max(1, Math.ceil(x - halfWidth)); col <= Math.min(cols - 2, x + halfWidth); col++) {
        const near = Math.min(1, (1 - Math.hypot((col - x) / halfWidth, (row - y) / halfHeight)) * slope);
        if (near > 0) height[row * cols + col] -= amount * near * near * (3 - 2 * near);
      }
    }
  };

  const step = () => {
    for (const thing of [ball, raft]) {
      if (!moves(thing)) continue;
      press(thing, -thing.depth);
      thing.x += (thing.toX - thing.x) * 0.22;
      thing.y += (thing.toY - thing.y) * 0.22;
      thing.dive += ((thing.wanted - thing.depth) * thing.pull - thing.dive * thing.drag) * STEP;
      thing.depth += thing.dive * STEP;
      press(thing, thing.depth);
    }
    for (let row = 1; row < rows - 1; row++) {
      for (let i = row * cols + 1; i < (row + 1) * cols - 1; i++) {
        const pull = (height[i - 1] + height[i + 1] + height[i - cols] + height[i + cols]) / 4 - height[i];
        speed[i] = (speed[i] + pull * TRAVEL) * FADE;
        next[i] = height[i] + speed[i] + pull * SMOOTH;
      }
    }
    [height, next] = [next, height];
    highest = 0;
    for (let i = 0; i < height.length; i++) highest = Math.max(highest, Math.abs(height[i]));
  };

  return {
    /** Columns and rows, with the edge: it stands still. */
    get size() {
      return [cols, rows];
    },
    /** Something moves, or did a moment ago. */
    get awake() {
      return highest > CALM || moves(ball) || moves(raft);
    },
    /** Calm water of this size. All places and sizes from outside are pixels, from the upper left corner. */
    fit(width, tall) {
      cols = Math.ceil(width / CELL) + 2;
      rows = Math.ceil(tall / CELL) + 2;
      [height, next, speed] = [0, 1, 2].map(() => new Float32Array(cols * rows));
      picture = new Uint8ClampedArray(cols * rows * 4).fill(128);
      highest = 0;
      for (const thing of [ball, raft]) Object.assign(thing, { depth: 0, dive: 0, wanted: 0 });
    },
    /** The pointer is in the water, here. */
    move(x, y) {
      ball.toX = x / CELL + 0.5;
      ball.toY = y / CELL + 0.5;
      if (!ball.wanted && Math.abs(ball.depth) < 0.05) Object.assign(ball, { x: ball.toX, y: ball.toY, drag: GLIDE });
      ball.wanted = 1;
    },
    /** A click. */
    drop() {
      ball.drag = BOB;
      ball.dive += 34;
    },
    leave() {
      ball.wanted = 0;
    },
    /** The raft lies here. While it still bobs, it keeps its place. */
    place(left, top, width, tall) {
      if (moves(raft)) return;
      const x = (left + width / 2) / CELL + 0.5;
      const y = (top + tall / 2) / CELL + 0.5;
      Object.assign(raft, { x, y, toX: x, toY: y, halfWidth: width / 2 / CELL, halfHeight: tall / 2 / CELL });
    },
    /** The raft has fallen on the water. */
    land() {
      raft.dive += 30;
    },
    /** Lets `seconds` pass. */
    run(seconds) {
      unused = Math.min(unused + seconds, STEP * 6);
      for (; unused >= STEP; unused -= STEP) step();
    },
    /** What the water does with the raft: how high it lifts it, and which side. */
    rock() {
      const [left, right, up, down] = [
        [-1, 0],
        [1, 0],
        [0, -1],
        [0, 1],
      ].map(([x, y]) => heightAt(raft.x + x * raft.halfWidth, raft.y + y * raft.halfHeight));
      const wanted = { lift: (left + right + up + down) / 4, x: down - up, y: right - left };
      for (const key in tilt) tilt[key] += (wanted[key] - tilt[key]) * 0.14;
      return tilt;
    },
    /** The surface as colours. */
    read() {
      for (let row = 1; row < rows - 1; row++) {
        for (let i = row * cols + 1; i < (row + 1) * cols - 1; i++) {
          const left = height[i - 1];
          const right = height[i + 1];
          const up = height[i - cols];
          const down = height[i + cols];
          picture[i * 4] = colour((right - left) * SLOPE);
          picture[i * 4 + 1] = colour((down - up) * SLOPE);
          picture[i * 4 + 2] = colour((height[i] * 4 - left - right - up - down) * CREST);
        }
      }
      return picture;
    },
  };
}
