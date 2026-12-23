/** Browsers of a student that get notifications while PrepMate is closed. */
import { setTimeout as pause } from 'node:timers/promises';
import { PushSubscription, User } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { resolveTimeZone } from './progress/time.js';
import { isPushAddress, pushKeys, sendPush } from './push/send.js';
import { textsFor } from './push/texts.js';

const MAX_BROWSERS = 10;
const TEST_TRIES = 9; // about 25 seconds

export const getPublicKey = async () => (await pushKeys()).publicKey;

/** Adds this browser or brings it up to date. A browser belongs to the account that used it last. */
export async function subscribe(userId, { endpoint, keys, tz }) {
  if (!isPushAddress(endpoint)) throw ApiError.badRequest('This browser uses an unknown push service.');
  const timeZone = resolveTimeZone(tz);
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const known = await PushSubscription.findOne({ endpoint }).lean();
    if (known && String(known.owner) === String(userId)) {
      await PushSubscription.updateOne({ _id: known._id }, { $set: { keys, timeZone } }, { runValidators: true });
      break;
    }
    if (known) await PushSubscription.deleteOne({ _id: known._id });
    try {
      await PushSubscription.create({ owner: userId, endpoint, keys, timeZone });
      break;
    } catch (err) {
      if (err?.code !== 11000 || attempt === 1) throw err;
    }
  }
  const extra = await PushSubscription.find({ owner: userId }).sort({ updatedAt: -1 }).skip(MAX_BROWSERS).select({ _id: 1 }).lean();
  for (const { _id } of extra) await PushSubscription.deleteOne({ _id });
}

export const unsubscribe = (userId, { endpoint }) => PushSubscription.deleteOne({ owner: userId, endpoint });

/** Shows that notifications reach this browser. */
export async function sendTest(userId, { endpoint }, { waitMs = 3000 } = {}) {
  const [subscription, user] = await Promise.all([PushSubscription.findOne({ owner: userId, endpoint }).lean(), User.findById(userId, { 'preferences.uiLanguage': 1 }).lean()]);
  if (!subscription) throw ApiError.notFound('Notifications are not switched on in this browser');
  const texts = textsFor(user?.preferences?.uiLanguage);
  const message = { title: texts.testTitle, body: texts.test(), url: '/account#reminders', tag: 'prepmate-test' };
  let result = await sendPush(subscription, message);
  for (let tries = 1; result === 'early' && tries < TEST_TRIES; tries += 1) {
    await pause(waitMs);
    result = await sendPush(subscription, message);
  }
  if (result === 'early') throw new ApiError(503, 'The push service does not know this browser yet. Try again in a minute.', 'PUSH_NOT_READY');
  if (result !== 'sent') {
    throw new ApiError(503, 'The push service of this browser did not take the notification.', 'PUSH_FAILED');
  }
}
