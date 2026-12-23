const STORAGE_KEY = 'prepmate:tryDraft';

/** YYYY-MM-DD for `days` from today in local time (matches <input type="date">). */
export function computeExamDate(days) {
  const safeDays = Math.max(1, Math.min(365, Number(days) || 7));
  const date = new Date();
  date.setHours(12, 0, 0, 0);
  date.setDate(date.getDate() + safeDays);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function saveTryDraft({ name, examDate }) {
  try {
    const cleanName = String(name ?? '').trim().slice(0, 120);
    const cleanDate = /^\d{4}-\d{2}-\d{2}$/.test(String(examDate ?? '')) ? String(examDate) : '';
    if (!cleanName && !cleanDate) return;
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ name: cleanName, examDate: cleanDate }));
  } catch {
    // Private browsing or blocked storage: skip silently.
  }
}

/** Returns `{ payload: { name, examDate } }` shaped for SetupForm's `draft` prop, or null. */
export function readTryDraft() {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    const name = typeof parsed.name === 'string' ? parsed.name.trim().slice(0, 120) : '';
    const examDate = typeof parsed.examDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(parsed.examDate) ? parsed.examDate : '';
    if (!name && !examDate) return null;
    return { payload: { name, examDate }, files: [], list: null };
  } catch {
    return null;
  }
}

export function clearTryDraft() {
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage errors.
  }
}
