import { useEffect, useMemo, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { useFetch } from '@/hooks/useAsync';
import { SubjectsContext, subjectColours } from '@/hooks/useSubjects';
import { subjectCovers } from '@/utils/subjectCovers';
import { SUBJECTS_CHANGED, listSubjects } from '@/services/subjects.service';

const fetchSubjects = (signal) => listSubjects({ signal });
const MIN_GAP_MS = 5000;

/** One list of subjects for the menu, the dashboard and the colours. */
export function SubjectsProvider({ children }) {
  const state = useFetch(fetchSubjects);
  const { data, reload } = state;
  const { pathname } = useLocation();
  const loadedFor = useRef(pathname);
  const loadedAt = useRef(0);

  // The counts in the menu change while studying: read them again on a new page. Going quickly through several
  // pages asks the server once, at the latest five seconds after the last time.
  useEffect(() => {
    if (loadedFor.current === pathname) return undefined;
    const load = () => {
      loadedFor.current = pathname;
      loadedAt.current = Date.now();
      reload();
    };
    const timer = window.setTimeout(load, Math.max(0, loadedAt.current + MIN_GAP_MS - Date.now()));
    return () => window.clearTimeout(timer);
  }, [pathname, reload]);

  useEffect(() => {
    window.addEventListener(SUBJECTS_CHANGED, reload);
    return () => window.removeEventListener(SUBJECTS_CHANGED, reload);
  }, [reload]);

  const colours = useMemo(() => subjectColours(data), [data]);
  const covers = useMemo(() => subjectCovers(data ?? []), [data]);
  const value = useMemo(
    () => ({
      data: state.data,
      error: state.error,
      loading: state.loading,
      initialLoading: state.initialLoading,
      reload: state.reload,
      setData: state.setData,
      colourOf: (id) => colours.get(id) ?? 1,
      coverOf: (id) => covers.get(id),
    }),
    [state.data, state.error, state.loading, state.initialLoading, state.reload, state.setData, colours, covers],
  );
  return <SubjectsContext.Provider value={value}>{children}</SubjectsContext.Provider>;
}
