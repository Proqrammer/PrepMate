import { useEffect } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { usePreferences } from '@/hooks/usePreferences';
import { useToast } from '@/hooks/useToast';
import { getToday } from '@/services/studyTools.service';
import { showLocalNotification } from '@/pwa/notify';
import { currentPush, syncPush } from '@/pwa/push';
import { localDateKey, nextReminderAt, reminderToday, remainingGoalText } from '@/pwa/reminders';
import { readJSON, writeJSON } from '@/utils/storage';
import { useT } from '@/i18n';

const MAX_DELAY = 6 * 60 * 60 * 1000; // re-plan at least every 6 h (sleeping laptops, DST)

/**
 * Daily study reminder (W2-B #11). While PrepMate is open (tab or installed app) it fires at the chosen
 * time: a local notification (if allowed) plus an in-app message, only when today's goal is not met yet.
 * If the time passed while PrepMate was closed, the in-app message is shown the next time it is opened
 * that day. A browser with push (pwa/push.js) gets the notification from the server, so only the message is shown.
 */
export function StudyReminders() {
  const t = useT();
  const { user, status } = useAuth();
  const { preferences, loaded } = usePreferences();
  const toast = useToast();
  const userId = status === 'authenticated' ? user?.id : null;
  const reminder = preferences.reminder;
  const reminderKey = `${reminder.enabled}|${reminder.time}|${(reminder.days ?? []).join(',')}`;

  useEffect(() => {
    if (userId) syncPush(userId);
  }, [userId]);

  useEffect(() => {
    if (!userId || !loaded || !reminder.enabled) return undefined;
    const storageKey = `prepmate:reminder:${userId}`;
    let timer = null;
    let cancelled = false;

    const fire = async ({ catchUp }) => {
      const dayKey = localDateKey(new Date());
      if (readJSON(storageKey, null) === dayKey) return;
      let text = t('reminders.timeToStudy');
      try {
        const today = await getToday();
        if (today.goalMet) {
          if (!cancelled) writeJSON(storageKey, dayKey); // goal already reached: stay quiet
          return;
        }
        text = remainingGoalText(today) ? t('reminders.dailyGoalLeft', { left: remainingGoalText(today) }) : text;
      } catch {
        // offline: keep the generic text
      }
      // Marked only now: a run that was cancelled while loading must not use up the reminder of the day.
      if (cancelled || readJSON(storageKey, null) === dayKey) return;
      writeJSON(storageKey, dayKey);
      if (!catchUp && !(await currentPush())) await showLocalNotification(t('reminders.notificationTitle'), { body: text, tag: 'prepmate-reminder', url: '/dashboard' });
      toast.info(t('reminders.toast', { text }), { duration: 12000 });
    };

    const plan = () => {
      if (cancelled) return;
      const now = new Date();
      const todayAt = reminderToday(reminder, now);
      if (todayAt && todayAt <= now) fire({ catchUp: now - todayAt > 2 * 60 * 1000 });
      const next = nextReminderAt(reminder, now);
      if (!next) return;
      timer = window.setTimeout(plan, Math.min(MAX_DELAY, Math.max(1000, next - now + 500)));
    };

    plan();
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      window.clearTimeout(timer);
      plan();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
    // reminderKey covers the reminder fields
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, loaded, reminderKey, toast, t]);

  return null;
}
