import api from './api';
import { timeZone } from './progress.service';

/** Calendar export (R3-1): .ics downloads and private subscription links. */

const filenameFrom = (header, fallback) => /filename="([^"]+)"/.exec(header ?? '')?.[1] ?? fallback;

const saveBlob = (blob, filename) => {
  const href = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = href;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
};

/** Downloads the .ics of one subject (`subjectId`) or of all subjects; resolves to { filename, eventCount }. */
export async function downloadCalendar(subjectId = null) {
  const url = subjectId ? `/subjects/${subjectId}/calendar.ics` : '/calendar.ics';
  const response = await api.get(url, { params: { tz: timeZone() }, responseType: 'blob', timeout: 60_000 });
  const filename = filenameFrom(response.headers['content-disposition'], 'prepmate.ics');
  saveBlob(response.data, filename);
  return { filename, eventCount: Number(response.headers['x-event-count'] ?? 0) };
}

export async function listCalendarFeeds({ subjectId, signal } = {}) {
  const { data } = await api.get('/calendar/feeds', { params: subjectId ? { subjectId } : {}, signal });
  return data.feeds;
}

/** Creates (or replaces) the link of a scope; resolves to { feed, token, path } — the token is shown only now. */
export async function createCalendarFeed(subjectId = null) {
  const { data } = await api.post('/calendar/feeds', { subjectId, tz: timeZone() });
  return data;
}

export async function revokeCalendarFeed(feedId) {
  await api.delete(`/calendar/feeds/${feedId}`);
}

/** Absolute https:// (and webcal://) address of a feed path on this site. */
export function feedUrls(path, origin = window.location.origin) {
  const https = new URL(path, origin).toString();
  return { https, webcal: https.replace(/^https?:/, 'webcal:') };
}

/** Subscriptions only work when calendar servers (Google, Microsoft) can reach this address. */
export function isLocalOrigin(origin = window.location.origin) {
  try {
    const { hostname } = new URL(origin);
    return (
      hostname === 'localhost' ||
      hostname.endsWith('.localhost') ||
      hostname === '[::1]' ||
      /^127\./.test(hostname) ||
      /^10\./.test(hostname) ||
      /^192\.168\./.test(hostname) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(hostname)
    );
  } catch {
    return false;
  }
}
