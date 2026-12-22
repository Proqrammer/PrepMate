import { recordStudySession } from '@/services/studyTools.service';
import { readJSON, writeJSON } from '@/utils/storage';

/**
 * Completed focus sessions waiting to be sent (W2-B). Safe to queue offline because the server
 * deduplicates by clientId; flushed on record, when the network returns and on app start.
 */
const keyFor = (userId) => `prepmate:pendingSessions:${userId}`;
const MAX_PENDING = 50;
let flushing = null;

export function queueSession(userId, session) {
  if (!userId) return;
  const pending = readJSON(keyFor(userId), []).filter((s) => s.clientId !== session.clientId);
  pending.push(session);
  writeJSON(keyFor(userId), pending.slice(-MAX_PENDING));
}

export const pendingSessionCount = (userId) => (userId ? readJSON(keyFor(userId), []).length : 0);

/** Sends queued sessions; keeps them on network errors, drops ones the server refuses (4xx). */
export function flushSessions(userId) {
  if (!userId || flushing) return flushing ?? Promise.resolve(0);
  flushing = (async () => {
    let sent = 0;
    for (const session of readJSON(keyFor(userId), [])) {
      try {
        await recordStudySession(session);
        sent += 1;
      } catch (error) {
        const status = error?.response?.status;
        if (!status || status >= 500 || status === 401 || status === 429) break; // retry later
        if (status === 404 && session.subjectId) {
          // The subject was deleted meanwhile: keep the minutes, drop the link.
          try {
            await recordStudySession({ ...session, subjectId: null });
            sent += 1;
          } catch {
            // give up on this one
          }
        }
      }
      writeJSON(
        keyFor(userId),
        readJSON(keyFor(userId), []).filter((s) => s.clientId !== session.clientId),
      );
    }
    return sent;
  })().finally(() => {
    flushing = null;
  });
  return flushing;
}
