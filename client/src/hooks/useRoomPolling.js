import { useCallback, useEffect, useRef, useState } from 'react';
import { getRoomState } from '@/services/groups.service';
import { clockOffset } from '@/utils/groups';
import { isCancelError } from '@/utils/errors';

const POLL_MS = 2000;
const HIDDEN_POLL_MS = 6000;

/**
 * Keeps a quiz room's state fresh by polling GET /rooms/:id?since=<version> every 2 s (6 s in a
 * background tab). Unchanged answers are tiny. Stops when the quiz is finished. `apply(room)` takes
 * the state returned by an action (join, answer, …) right away; `pollNow()` asks immediately, e.g.
 * when the local countdown reaches 0. `offset` = server clock − device clock (ms).
 */
export function useRoomPolling(roomId) {
  const [room, setRoom] = useState(null);
  const [error, setError] = useState(null);
  const [offset, setOffset] = useState(0);
  const versionRef = useRef(undefined);
  const statusRef = useRef(null);
  const timerRef = useRef(null);
  const inFlight = useRef(null);

  const apply = useCallback((next) => {
    if (!next) return;
    setOffset(clockOffset(next.serverNow));
    if (next.unchanged) return;
    if (versionRef.current !== undefined && next.version < versionRef.current) return; // stale answer
    versionRef.current = next.version;
    statusRef.current = next.status;
    setRoom(next);
    setError(null);
  }, []);

  const poll = useCallback(async () => {
    if (inFlight.current) return inFlight.current;
    const controller = new AbortController();
    const request = getRoomState(roomId, { since: versionRef.current, signal: controller.signal })
      .then(apply)
      .catch((err) => {
        if (!isCancelError(err)) setError(err);
      })
      .finally(() => {
        inFlight.current = null;
      });
    request.abort = () => controller.abort();
    inFlight.current = request;
    return request;
  }, [roomId, apply]);

  useEffect(() => {
    versionRef.current = undefined;
    let stopped = false;
    const loop = async () => {
      await poll();
      if (stopped || statusRef.current === 'finished') return;
      timerRef.current = setTimeout(loop, document.hidden ? HIDDEN_POLL_MS : POLL_MS);
    };
    loop();
    const onVisible = () => {
      if (!document.hidden) poll();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      stopped = true;
      clearTimeout(timerRef.current);
      inFlight.current?.abort?.();
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [poll]);

  return { room, error, offset, apply, pollNow: poll };
}
