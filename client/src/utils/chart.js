/** Which of `count` equal columns lies at `share` (0…1) of the width. */
export function columnOf(share, count) {
  return Math.min(count - 1, Math.max(0, Math.floor(share * count)));
}

/** Which of `count` points, spread from the first to the last pixel, is nearest to `share` (0…1). */
export function pointOf(share, count) {
  return Math.min(count - 1, Math.max(0, Math.round(share * (count - 1))));
}

/** The value the arrow keys go to; `null` = a key the chart does not use. `rows`: how far left and right jump when values stand below each other. */
export function stepTo(key, index, count, rows = 1) {
  const last = count - 1;
  const from = index ?? last;
  const moves = { ArrowLeft: from - rows, ArrowRight: from + rows, Home: 0, End: last };
  if (rows > 1) Object.assign(moves, { ArrowUp: from - 1, ArrowDown: from + 1 });
  if (!(key in moves)) return null;
  if (index === null && key.startsWith('Arrow')) return last;
  return Math.min(last, Math.max(0, moves[key]));
}

/**
 * Steps 0…4 for the colour of a day, fitted to the student's own days: the darkest step is where the busiest tenth begins,
 * so one very long day does not make all others pale. Few activities never look like many (at least 4 for the darkest).
 */
export function heatScale(totals) {
  const active = totals.filter((total) => total > 0).sort((a, b) => a - b);
  const top = Math.max(4, active[Math.floor((active.length - 1) * 0.9)] ?? 0);
  return (total) => (total > 0 ? Math.min(4, Math.max(1, Math.ceil((total / top) * 4))) : 0);
}

/** The last seven days: their sum, the sum of the seven before them (null when the data does not reach so far) and the strongest day. */
export function weekOf(days) {
  const sum = (list) => list.reduce((all, day) => all + day.total, 0);
  const week = days.slice(-7);
  const strongest = Math.max(0, ...week.map((day) => day.total));
  return {
    days: week,
    total: sum(week),
    before: days.length >= 14 ? sum(days.slice(-14, -7)) : null,
    strongest: strongest ? week.findLastIndex((day) => day.total === strongest) : null,
  };
}
