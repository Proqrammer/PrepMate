export const SPARK_DAYS = 14;
export const REFRESH_MS = 20_000;

export const sumOf = (points, key) => points.reduce((sum, point) => sum + (point[key] ?? 0), 0);

/** The last seven days against the seven before them: +3 = three more. */
export const weekTrend = (points, key) => sumOf(points.slice(-7), key) - sumOf(points.slice(-14, -7), key);

/** The top of the scale: a round number, even, so that the middle line is a whole number too. */
export function niceMax(value) {
  if (value <= 4) return 4;
  const step = 10 ** Math.floor(Math.log10(value));
  const top = Math.ceil(value / step) * step;
  return top % 2 ? top + 1 : top;
}

/** Which of `count` equal columns lies under the pointer. */
export function columnAt(event, element, count) {
  const box = element.getBoundingClientRect();
  return Math.min(count - 1, Math.max(0, Math.floor(((event.clientX - box.left) / box.width) * count)));
}
