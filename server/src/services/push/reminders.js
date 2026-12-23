/** The daily reminder for browsers in which PrepMate is closed. Looks once a minute whose time has come. */
import mongoose from 'mongoose';
import pLimit from 'p-limit';
import { PushSubscription, User } from '../../models/index.js';
import { logger } from '../../utils/logger.js';
import { normalizePreferences } from '../preferences.service.js';
import { localDayKey, resolveTimeZone } from '../progress/time.js';
import { getToday as getQuestions } from '../recall.service.js';
import { getToday as getGoal } from '../today.service.js';
import { sendPush } from './send.js';
import { textsFor } from './texts.js';

const EVERY_MS = 60_000;
/** The server may have been off at the chosen time: a little later is fine, much later is not. */
export const LATEST_MIN = 90;

/** Day and minute of the day in a time zone. */
export const localTime = (now, zone) => {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now);
  const value = (type) => Number(parts.find((part) => part.type === type).value);
  const day = localDayKey(now, zone);
  return { day, weekday: new Date(`${day}T00:00:00Z`).getUTCDay(), minute: value('hour') * 60 + value('minute') };
};

/** Reminder schedule day key that is currently due for this subscription, or null. */
export const dueDayFor = (reminder, subscription, now) => {
  if (!reminder?.enabled) return null;
  const { day, weekday, minute } = localTime(now, resolveTimeZone(subscription.timeZone));
  const [hours, minutes] = reminder.time.split(':').map(Number);
  const scheduled = hours * 60 + minutes;
  const lateToday = minute - scheduled;
  if (lateToday >= 0 && lateToday <= LATEST_MIN && reminder.days.includes(weekday) && subscription.lastSentOn !== day) {
    return day;
  }
  // Wrap across midnight when the scheduled window straddles 00:00 (e.g. 23:30 checked at 00:15).
  const yesterday = new Date(new Date(`${day}T00:00:00Z`).getTime() - 86_400_000);
  const yesterdayDay = yesterday.toISOString().slice(0, 10);
  const yesterdayWeekday = yesterday.getUTCDay();
  const lateYesterday = minute + 1440 - scheduled;
  if (lateYesterday >= 0 && lateYesterday <= LATEST_MIN && reminder.days.includes(yesterdayWeekday) && subscription.lastSentOn !== yesterdayDay) {
    return yesterdayDay;
  }
  return null;
};

/** Is it time for this browser? Pure. */
export const isDue = (reminder, subscription, now) => Boolean(dueDayFor(reminder, subscription, now));

/** What to say, or null when everything is done. Pure. `questions`: recall today, `goal`: goal of the day. */
export const messageFor = ({ questions, goal, language }) => {
  const texts = textsFor(language);
  const { course, courses = [], remaining = 0 } = questions ?? {};
  const say = (body, url) => ({ title: texts.title, body, url });
  const near = courses.find((item) => item.daysLeft === 0) ?? courses.find((item) => item.daysLeft === 1);
  if (near) return say(texts[near.daysLeft ? 'tomorrow' : 'today']({ course: near.name }), `/subjects/${near.id}/last-day`);
  if (remaining > 0) return say(texts.questions({ count: remaining, course: course.name }), `/today?subject=${course.id}`);
  if (!course?.total && goal && !goal.goalMet) return say(texts.goal(), '/dashboard');
  return null;
};

const remind = async (user, subscriptions) => {
  const tz = subscriptions[0].timeZone;
  const questions = await getQuestions(user._id, { tz });
  const goal = questions.course?.total ? null : await getGoal(user._id, { tz });
  const message = messageFor({ questions, goal, language: user.preferences?.uiLanguage });
  if (!message) return 0;
  const results = await Promise.allSettled(subscriptions.map((subscription) => sendPush(subscription, message)));
  return results.filter((r) => r.status === 'fulfilled' && r.value === 'sent').length;
};

/** One look. The day is written down first, so that a slow or failing one is never sent twice. */
export async function sendDueReminders(now = new Date()) {
  const subscriptions = await PushSubscription.find({}).lean();
  if (!subscriptions.length) return 0;
  const owners = [...new Set(subscriptions.map(({ owner }) => String(owner)))];
  const users = await User.find({ _id: mongoose.trusted({ $in: owners }), disabled: mongoose.trusted({ $ne: true }) }, { preferences: 1 }).lean();
  const limit = pLimit(5);
  let count = 0;
  await Promise.all(
    users.map((user) =>
      limit(async () => {
        const { reminder } = normalizePreferences(user.preferences);
        const claimed = [];
        for (const subscription of subscriptions) {
          if (String(subscription.owner) !== String(user._id)) continue;
          const day = dueDayFor(reminder, subscription, now);
          if (!day) continue;
          const { modifiedCount } = await PushSubscription.updateOne(
            { _id: subscription._id, lastSentOn: subscription.lastSentOn ?? null },
            { $set: { lastSentOn: day } },
          );
          if (modifiedCount) claimed.push(subscription);
        }
        if (!claimed.length) return;
        const sent = await remind(user, claimed).catch((err) => {
          logger.warn('A reminder could not be prepared', { error: String(err?.message).slice(0, 200) });
          return 0;
        });
        count += sent;
      }),
    ),
  );
  return count;
}

let timer = null;
let looking = null;
export function startReminders() {
  timer ??= setInterval(() => {
    looking ??= sendDueReminders()
      .catch((err) => logger.warn('Reminders could not be checked', { error: String(err?.message).slice(0, 200) }))
      .finally(() => {
        looking = null;
      });
  }, EVERY_MS);
  timer.unref();
}
export async function stopReminders() {
  clearInterval(timer);
  timer = null;
  await looking;
}
