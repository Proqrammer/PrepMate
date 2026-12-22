/**
 * Brute-force protection for invite codes: at most MAX_FAILURES unknown/expired codes per user per
 * WINDOW_MS (in memory, one API instance; an IP-based express-rate-limit guards the routes as well).
 * Active in tests too, so it can be tested.
 */
import { ApiError } from '../../utils/ApiError.js';

export const INVITE_WINDOW_MS = 15 * 60 * 1000;
export const INVITE_MAX_FAILURES = 10;

const failures = new Map(); // userId -> number[] (timestamps)

const recent = (userId, now) => (failures.get(String(userId)) ?? []).filter((t) => now - t < INVITE_WINDOW_MS);

export function assertInviteAttemptsLeft(userId, now = Date.now()) {
  const list = recent(userId, now);
  if (list.length >= INVITE_MAX_FAILURES) {
    const retryMin = Math.max(1, Math.ceil((INVITE_WINDOW_MS - (now - list[0])) / 60000));
    throw new ApiError(429, `Too many invalid invite codes. Please wait ${retryMin} minutes and try again.`, 'RATE_LIMITED');
  }
}

export function recordInviteFailure(userId, now = Date.now()) {
  const list = recent(userId, now);
  list.push(now);
  failures.set(String(userId), list);
  if (failures.size > 10_000) {
    for (const [key, times] of failures) if (!times.some((t) => now - t < INVITE_WINDOW_MS)) failures.delete(key);
  }
}

export function resetInviteFailures(userId) {
  if (userId === undefined) failures.clear();
  else failures.delete(String(userId));
}
