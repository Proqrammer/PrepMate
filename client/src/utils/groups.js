/** Pure helpers for study groups and quiz rooms (W3 #13). */
import { t, getLanguage } from '../i18n/core.js';


/** Full invite link for a code, e.g. https://app.example/join/ABCD-EFGH-JKMN */
export function inviteLink(code, origin = typeof window === 'undefined' ? '' : window.location.origin) {
  return `${origin}/join/${code}`;
}

/** Accepts a pasted code or a whole invite link; returns the code part (not validated). */
export function extractInviteCode(input) {
  const text = String(input ?? '').trim();
  const fromLink = text.match(/\/join\/([A-Za-z0-9-]+)/);
  return (fromLink ? fromLink[1] : text).replace(/\s+/g, '').toUpperCase();
}

/** Milliseconds the server clock is ahead of this device (serverNow was read at `receivedAt`). */
export function clockOffset(serverNow, receivedAt = Date.now()) {
  const server = new Date(serverNow).getTime();
  return Number.isFinite(server) ? server - receivedAt : 0;
}

/** Whole seconds left until `endsAt` on the server clock, never negative. */
export function secondsLeft(endsAt, offsetMs = 0, now = Date.now()) {
  if (!endsAt) return 0;
  return Math.max(0, Math.ceil((new Date(endsAt).getTime() - (now + offsetMs)) / 1000));
}

export const OPTION_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

export const ITEM_KIND_LABELS = { get mcq() { return t('common.multipleChoice'); }, get open() { return t('common.openQuestion'); }, get outline() { return t('groups.itemKinds.outline'); } };

export function setCountsLabel(counts = {}) {
  const parts = [];
  if (counts.mcq) parts.push(t('groups.counts.mcq', { count: counts.mcq }));
  if (counts.open) parts.push(t('groups.counts.open', { count: counts.open }));
  if (counts.outline) parts.push(t('groups.counts.outline', { count: counts.outline }));
  return parts.join(' · ') || t('groups.counts.none');
}

/** "1st", "2nd", "11th" in English; other languages have one written form (see groups.ordinal). */
export function ordinal(n) {
  if (getLanguage() !== 'en') return t('groups.ordinal', { n });
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  return `${n}${{ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] ?? 'th'}`;
}
