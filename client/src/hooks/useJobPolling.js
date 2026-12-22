import { useCallback, useEffect, useRef, useState } from 'react';
import { getJob, isJobActive } from '@/services/generation.service';
import { getErrorStatus } from '@/utils/errors';

const POLL_INTERVAL_MS = 2500;
const MAX_CONSECUTIVE_FAILURES = 5;

/**
 * Poll GET /jobs/:id every 2.5 s while the job is queued or running.
 * Stops on unmount, on completion/failure, or after repeated network errors.
 *
 * @param initialJob job to resume (e.g. latestJob from GET /subjects/:id)
 * @param callbacks { onComplete(job), onFailed(job) }
 */
export function useJobPolling(initialJob, { onComplete, onFailed } = {}) {
  const [job, setJob] = useState(initialJob ?? null);
  const [failures, setFailures] = useState(0);
  const [pollError, setPollError] = useState(null);
  const callbacksRef = useRef({ onComplete, onFailed });

  useEffect(() => {
    callbacksRef.current = { onComplete, onFailed };
  }, [onComplete, onFailed]);

  const active = isJobActive(job);
  const stalled = failures >= MAX_CONSECUTIVE_FAILURES;

  useEffect(() => {
    if (!job || !isJobActive(job) || stalled) return undefined;
    const controller = new AbortController();

    const timer = window.setTimeout(async () => {
      try {
        const next = await getJob(job.id, { signal: controller.signal });
        if (controller.signal.aborted) return;
        setFailures(0);
        setPollError(null);
        setJob(next);
        if (next.status === 'completed') callbacksRef.current.onComplete?.(next);
        if (next.status === 'failed') callbacksRef.current.onFailed?.(next);
      } catch (error) {
        if (controller.signal.aborted) return;
        if (getErrorStatus(error) === 404) {
          setJob(null);
          return;
        }
        setPollError(error);
        setFailures((count) => count + 1);
      }
    }, POLL_INTERVAL_MS);

    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [job, failures, stalled]);

  /** Start tracking a (new) job, e.g. the one returned by POST /generate. */
  const track = useCallback((nextJob) => {
    setFailures(0);
    setPollError(null);
    setJob(nextJob ?? null);
  }, []);

  /** Resume polling after it stalled on network errors. */
  const resume = useCallback(() => {
    setFailures(0);
    setPollError(null);
  }, []);

  return { job, active, stalled, pollError, track, resume };
}
