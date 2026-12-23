import { useEffect, useMemo, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { useFetch } from '@/hooks/useAsync';
import { SubjectsContext, subjectColours } from '@/hooks/useSubjects';
import { SUBJECTS_CHANGED, listSubjects } from '@/services/subjects.service';

const fetchSubjects = (signal) => listSubjects({ signal });

/** One list of subjects for the menu, the dashboard and the colours. */
export function SubjectsProvider({ children }) {
  const state = useFetch(fetchSubjects);
  const { data, reload } = state;
  const { pathname } = useLocation();
  const loadedFor = useRef(pathname);

  // The counts in the menu change while studying: read them again on every new page.
  useEffect(() => {
    if (loadedFor.current === pathname) return;
    loadedFor.current = pathname;
    reload();
  }, [pathname, reload]);

  useEffect(() => {
    window.addEventListener(SUBJECTS_CHANGED, reload);
    return () => window.removeEventListener(SUBJECTS_CHANGED, reload);
  }, [reload]);

  const colours = useMemo(() => subjectColours(data), [data]);
  const value = useMemo(
    () => ({
      data: state.data,
      error: state.error,
      loading: state.loading,
      initialLoading: state.initialLoading,
      reload: state.reload,
      setData: state.setData,
      colourOf: (id) => colours.get(id) ?? 1,
    }),
    [state.data, state.error, state.loading, state.initialLoading, state.reload, state.setData, colours],
  );
  return <SubjectsContext.Provider value={value}>{children}</SubjectsContext.Provider>;
}
