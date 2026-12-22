import { useCallback, useEffect, useRef, useState } from 'react';
import { getPlanProgress, importPlanTicks, setPlanTask } from '@/services/progress.service';
import { getErrorCode, getErrorMessage, isCancelError } from '@/utils/errors';
import { readJSON, removeKey } from '@/utils/storage';
import { t } from '../i18n/core.js';

/** Key under which older versions kept plan ticks in this browser. */
export const legacyPlanKey = (plan) => `prepmate:plan:${plan.id}:${plan.generatedAt ?? ''}`;

/**
 * Study-plan ticks stored on the server (same on every device). Ticks still kept in this browser
 * from older versions are imported once and then removed locally. Toggling is optimistic.
 * Returns { done: Set<string>, toggle(key), loading, error, stale }.
 */
export function usePlanProgress(subjectId, plan, { onError } = {}) {
  const [done, setDone] = useState(() => new Set());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [stale, setStale] = useState(false);
  const versionRef = useRef(null);
  const onErrorRef = useRef(onError);
  useEffect(() => {
    onErrorRef.current = onError;
  }, [onError]);

  useEffect(() => {
    const controller = new AbortController();
    const load = async () => {
      try {
        let progress = await getPlanProgress(subjectId, { signal: controller.signal });
        versionRef.current = progress.planVersion;
        const legacy = readJSON(legacyPlanKey(plan), null);
        if (Array.isArray(legacy) && progress.planVersion) {
          const keys = legacy.filter((key) => typeof key === 'string' && /^\d{1,3}:\d{1,3}$/.test(key));
          if (keys.length) progress = await importPlanTicks(subjectId, { planVersion: progress.planVersion, keys });
          removeKey(legacyPlanKey(plan));
        }
        if (!controller.signal.aborted) {
          setDone(new Set(Object.keys(progress.done ?? {})));
          setLoading(false);
        }
      } catch (loadError) {
        if (controller.signal.aborted || isCancelError(loadError)) return;
        // Fall back to the browser copy so the plan is still usable offline.
        setDone(new Set(readJSON(legacyPlanKey(plan), [])));
        setError(loadError);
        setLoading(false);
      }
    };
    load();
    return () => controller.abort();
  }, [subjectId, plan]);

  const toggle = useCallback(
    async (key) => {
      const nextDone = !done.has(key);
      setDone((current) => {
        const next = new Set(current);
        if (nextDone) next.add(key);
        else next.delete(key);
        return next;
      });
      try {
        const progress = await setPlanTask(subjectId, { planVersion: versionRef.current, key, done: nextDone });
        setDone(new Set(Object.keys(progress.done ?? {})));
        setError(null);
      } catch (saveError) {
        // Roll back the optimistic change.
        setDone((current) => {
          const next = new Set(current);
          if (nextDone) next.delete(key);
          else next.add(key);
          return next;
        });
        if (getErrorCode(saveError) === 'PLAN_CHANGED') setStale(true);
        onErrorRef.current?.(getErrorMessage(saveError, t('plan.tickNotSaved')));
      }
    },
    [done, subjectId],
  );

  return { done, toggle, loading, error, stale };
}
