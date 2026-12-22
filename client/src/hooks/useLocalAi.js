import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  getSubjectLocalAi,
  listTranslations,
  skipLocalAiRun,
  startLocalAiRun,
  updateSubjectLocalAi,
} from '@/services/localAi.service';
import { isRunActive, translationMap } from '@/utils/localAi';
import { isCancelError } from '@/utils/errors';

const POLL_MS = 3000;
const viewKey = (subjectId) => `prepmate:notes-view:${subjectId}`;

const readView = (subjectId) => {
  try {
    return window.localStorage.getItem(viewKey(subjectId)) === 'translated' ? 'translated' : 'original';
  } catch {
    return 'original';
  }
};

/**
 * R3-C: a subject's optional local-AI state — settings, the latest run (polled while it works),
 * translations / simple explanations, and the notes view ("original" | "translated", remembered
 * per subject in this browser). `refreshKey` (e.g. the generation job status) reloads the state.
 */
export function useLocalAi(subjectId, { refreshKey } = {}) {
  const [info, setInfo] = useState(null);
  const [data, setData] = useState(null); // { language, languageName, translations }
  const [error, setError] = useState(null);
  const [view, setViewState] = useState(() => readView(subjectId));

  const loadTranslations = useCallback(
    (signal) =>
      listTranslations(subjectId, { signal }).then(setData, (err) => {
        if (!isCancelError(err)) setError(err);
      }),
    [subjectId],
  );

  const loadInfo = useCallback(
    (signal) =>
      getSubjectLocalAi(subjectId, { signal }).then(
        (next) => {
          setInfo(next);
          setError(null);
          return next;
        },
        (err) => {
          if (!isCancelError(err)) setError(err);
          return null;
        },
      ),
    [subjectId],
  );

  // Initial load (and after a generation finished).
  useEffect(() => {
    const controller = new AbortController();
    getSubjectLocalAi(subjectId, { signal: controller.signal })
      .then((next) => {
        setInfo(next);
        setError(null);
        if (next.enabled || next.run) return listTranslations(subjectId, { signal: controller.signal }).then(setData);
        return null;
      })
      .catch((err) => {
        if (!isCancelError(err)) setError(err);
      });
    return () => controller.abort();
  }, [subjectId, refreshKey]);

  // Poll while the local AI works; translations are reloaded whenever a step finished or it stopped,
  // so finished topics appear right away.
  const active = isRunActive(info?.run);
  const lastDone = useRef(null);
  useEffect(() => {
    if (!active) return undefined;
    const timer = window.setInterval(() => {
      getSubjectLocalAi(subjectId)
        .then((next) => {
          setInfo(next);
          const done = next.run?.done ?? null;
          if (!isRunActive(next.run) || done !== lastDone.current) {
            lastDone.current = done;
            return listTranslations(subjectId).then(setData);
          }
          return null;
        })
        .catch(() => {});
    }, POLL_MS);
    return () => window.clearInterval(timer);
  }, [active, subjectId]);

  const setView = useCallback(
    (next) => {
      setViewState(next);
      try {
        window.localStorage.setItem(viewKey(subjectId), next);
      } catch {
        // private mode: not remembered
      }
    },
    [subjectId],
  );

  const start = useCallback(async () => {
    const run = await startLocalAiRun(subjectId);
    setInfo((current) => (current ? { ...current, run } : current));
    return run;
  }, [subjectId]);

  const skip = useCallback(async () => {
    const run = await skipLocalAiRun(subjectId);
    setInfo((current) => (current ? { ...current, run } : current));
    loadTranslations();
    return run;
  }, [subjectId, loadTranslations]);

  const updateSettings = useCallback(
    async (changes) => {
      const settings = await updateSubjectLocalAi(subjectId, changes);
      setInfo((current) => (current ? { ...current, settings } : current));
      return settings;
    },
    [subjectId],
  );

  const byTopic = useMemo(() => translationMap(data?.translations), [data]);
  const hasTranslations = useMemo(() => (data?.translations ?? []).some((t) => t.has?.text || t.has?.terms), [data]);
  const hasSimple = useMemo(() => (data?.translations ?? []).some((t) => t.has?.simple && t.simple?.length), [data]);
  const visible = Boolean(info && (info.enabled || info.run || hasTranslations || hasSimple));

  return {
    info,
    error,
    visible,
    active,
    view: hasTranslations ? view : 'original',
    setView,
    byTopic,
    hasTranslations,
    hasSimple,
    language: data?.language ?? info?.language ?? 'en',
    start,
    skip,
    updateSettings,
    reload: () => loadInfo().then(() => loadTranslations()),
  };
}
