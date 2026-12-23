export const TRY_DAY_OPTIONS = [3, 7, 14, 30];

export const TRY_TOPICS = [
  { id: 'science', ideaIds: ['tilt', 'angle', 'days', 'distance'] },
  { id: 'biology', ideaIds: ['inputs', 'chlorophyll', 'stages', 'outputs'] },
  { id: 'history', ideaIds: ['movable', 'cost', 'languages', 'spread'] },
];

/** Honest rule-based estimate of minutes per day from time left and missed ideas (no fake stats). */
export function estimateDailyMinutes(daysLeft, missedCount) {
  const urgency = daysLeft <= 3 ? 25 : daysLeft <= 7 ? 20 : daysLeft <= 14 ? 15 : 10;
  const extra = missedCount >= 3 ? 10 : missedCount >= 1 ? 5 : 0;
  return urgency + extra;
}
