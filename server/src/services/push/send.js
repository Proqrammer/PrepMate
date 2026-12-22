/**
 * Web push: a short encrypted message to one browser, through the push service of that browser (Google,
 * Mozilla, Apple or Microsoft). They see when a message is sent and to which browser, not what it says.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import * as webpush from 'web-push';
import { env } from '../../config/env.js';
import { PushSubscription } from '../../models/index.js';
import { logger } from '../../utils/logger.js';

/** The server posts to this address, so only the real push services are allowed. */
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /^web\.push\.apple\.com$/, /^[a-z0-9-]+\.notify\.windows\.com$/];

export const isPushAddress = (value) => {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.port && !url.username && !url.password && PUSH_HOSTS.some((host) => host.test(url.hostname));
  } catch {
    return false;
  }
};

/** Contact for the push services: the address of a public installation, never a person's email. */
const contact = () => {
  const url = env.CLIENT_URL.split(',')[0].trim();
  return /^https:\/\/(?!localhost)/.test(url) ? url : 'mailto:prepmate@example.com';
};

let keys = null;
/** The key pair of this installation: made once and kept in a file, because browsers are tied to it. */
export const pushKeys = () => {
  keys ??= (async () => {
    try {
      return JSON.parse(await fs.readFile(env.PUSH_KEYS_FILE, 'utf8'));
    } catch (err) {
      if (err.code !== 'ENOENT') throw err;
    }
    const made = webpush.generateVAPIDKeys();
    await fs.mkdir(path.dirname(env.PUSH_KEYS_FILE), { recursive: true });
    await fs.writeFile(env.PUSH_KEYS_FILE, JSON.stringify(made), { mode: 0o600, flag: 'wx' });
    return made;
  })().catch((err) => {
    keys = null;
    throw err;
  });
  return keys;
};

let deliver = (...args) => webpush.sendNotification(...args);
/** Test hook: null restores the real one. */
export const __setDeliverForTests = (fn) => {
  deliver = fn ?? ((...args) => webpush.sendNotification(...args));
};

/** Google answers "gone" for some seconds after a browser has subscribed, so a new one is not forgotten for that. */
const NEW_MS = 10 * 60_000;
const isNew = ({ createdAt }) => Date.now() - new Date(createdAt).getTime() < NEW_MS;

/** @returns {Promise<'sent' | 'early' | 'failed'>} `early`: try again in a moment. A browser that is gone is forgotten. */
export async function sendPush(subscription, { title, body, url = '/dashboard', tag = 'prepmate-reminder' }) {
  const { publicKey, privateKey } = await pushKeys();
  try {
    await deliver({ endpoint: subscription.endpoint, keys: { p256dh: subscription.keys.p256dh, auth: subscription.keys.auth } }, JSON.stringify({ title, body, url, tag }), {
      vapidDetails: { subject: contact(), publicKey, privateKey },
      TTL: 3 * 60 * 60, // a reminder of this morning is of no use tonight
      urgency: 'normal',
      timeout: 15_000,
    });
    return 'sent';
  } catch (err) {
    if (err?.statusCode === 404 || err?.statusCode === 410) {
      if (isNew(subscription)) return 'early';
      await PushSubscription.deleteOne({ _id: subscription._id });
    } else logger.warn('A notification could not be sent', { status: err?.statusCode, error: String(err?.message).slice(0, 200) });
    return 'failed';
  }
}
