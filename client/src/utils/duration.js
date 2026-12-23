/** "12 min 5 s" from seconds. */
import { t } from '../i18n/core.js';

export function formatDuration(seconds) {
  if (typeof seconds !== 'number') return '';
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  if (!m) return t('common.seconds', { count: s });
  return s ? t('common.minutesSeconds', { minutes: m, seconds: s }) : t('common.minutes', { count: m });
}

/** "1:05:09" / "12:04" countdown clock from seconds. */
export function formatClock(totalSeconds) {
  const s = Math.max(0, Math.ceil(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}
