/**
 * W3 (#14): admin role bootstrap (ADMIN_EMAILS), disabled accounts and cheap "last active" tracking.
 */
import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { User, UserActivityDay } from '../models/index.js';
import { logger } from '../utils/logger.js';

/** lastActiveAt is written at most this often per user. */
export const ACTIVITY_WRITE_INTERVAL_MS = 60 * 60 * 1000;

export const isAdminEmail = (email) => Boolean(email) && env.ADMIN_EMAILS.includes(String(email).toLowerCase());
/**
 * Anyone can register any address, so where emails can really be delivered (SMTP) and always in
 * production, an ADMIN_EMAILS account becomes admin only after its address was confirmed. On
 * localhost without SMTP the first admin could not open the outbox to confirm, so it is not required.
 */
const ADMIN_NEEDS_VERIFIED_EMAIL = env.isProduction || Boolean(env.SMTP_HOST);
export const roleForUser = ({ email, emailVerified }) =>
  isAdminEmail(email) && (!ADMIN_NEEDS_VERIFIED_EMAIL || emailVerified !== false) ? 'admin' : 'user';

// Ids of disabled accounts, so requireAuth can reject their still-valid access tokens without a DB
// read. One API instance (see README): disable/enable update this set directly.
const disabledUserIds = new Set();

export const isDisabledCached = (userId) => disabledUserIds.has(String(userId));
export const setDisabledCached = (userId, disabled) => {
  if (disabled) disabledUserIds.add(String(userId));
  else disabledUserIds.delete(String(userId));
};

// Access tokens are stateless (15 min). After a password reset or account deletion the ones already
// issued must stop working too: the moment of the last revocation per user, in this process.
const MAX_REVOCATIONS = 10_000;
const accessRevokedAt = new Map();
export const revokeAccessTokens = (userId, at = Date.now()) => {
  accessRevokedAt.delete(String(userId)); // re-insert: the map stays ordered by time
  accessRevokedAt.set(String(userId), at);
  if (accessRevokedAt.size > MAX_REVOCATIONS) accessRevokedAt.delete(accessRevokedAt.keys().next().value);
};
export const isAccessTokenRevoked = (userId, issuedAtMs) => {
  const at = accessRevokedAt.get(String(userId));
  return at !== undefined && !(issuedAtMs > at);
};
export const clearAccessRevocations = () => {
  accessRevokedAt.clear();
};

/**
 * Startup: ADMIN_EMAILS is the only source of the admin role — listed emails become admins, every
 * other admin becomes a normal user. Also loads the disabled-account cache.
 */
export async function syncAdminRoles() {
  const emails = [...env.ADMIN_EMAILS];
  const verified = ADMIN_NEEDS_VERIFIED_EMAIL ? { emailVerified: mongoose.trusted({ $ne: false }) } : {};
  if (ADMIN_NEEDS_VERIFIED_EMAIL) await User.updateMany({ role: 'admin', emailVerified: false }, { $set: { role: 'user' } });
  const [promoted, demoted] = await Promise.all([
    emails.length
      ? User.updateMany({ email: mongoose.trusted({ $in: emails }), role: mongoose.trusted({ $ne: 'admin' }), ...verified }, { $set: { role: 'admin' } })
      : { modifiedCount: 0 },
    User.updateMany(
      { role: 'admin', ...(emails.length ? { email: mongoose.trusted({ $nin: emails }) } : {}) },
      { $set: { role: 'user' } },
    ),
  ]);
  const disabled = await User.find({ disabled: true }, { _id: 1 }).lean();
  disabledUserIds.clear();
  for (const user of disabled) disabledUserIds.add(String(user._id));
  if (promoted.modifiedCount || demoted.modifiedCount) {
    logger.info(`Admin roles synced from ADMIN_EMAILS (+${promoted.modifiedCount} / -${demoted.modifiedCount})`);
  }
}

const utcDay = (date) => date.toISOString().slice(0, 10);

/**
 * Called on login, register and refresh: keeps the role in line with ADMIN_EMAILS and records activity
 * (lastActiveAt + one UserActivityDay per UTC day) at most once per hour. Mutates and returns `user`.
 */
export async function applySessionState(user, now = new Date()) {
  const set = {};
  const role = roleForUser(user);
  if ((user.role || 'user') !== role) set.role = role;
  const last = user.lastActiveAt ? new Date(user.lastActiveAt) : null;
  const touch = !last || now - last >= ACTIVITY_WRITE_INTERVAL_MS || utcDay(last) !== utcDay(now);
  if (touch) set.lastActiveAt = now;
  if (Object.keys(set).length) {
    // No updatedAt change: the refresh-token writes use updatedAt for optimistic concurrency.
    await User.updateOne({ _id: user._id }, { $set: set }, { timestamps: false });
    Object.assign(user, set);
  }
  if (touch) {
    await UserActivityDay.updateOne(
      { user: user._id, day: utcDay(now) },
      { $setOnInsert: { user: user._id, day: utcDay(now), createdAt: now } },
      { upsert: true },
    ).catch((err) => {
      if (err?.code !== 11000) throw err;
    });
  }
  return user;
}
