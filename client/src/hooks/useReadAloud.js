import { useContext } from 'react';
import { ReadAloudContext } from '@/context/ReadAloudContext';

/** R3-B: the app-wide read-aloud player (one voice at a time). */
export function useReadAloud() {
  const context = useContext(ReadAloudContext);
  if (!context) throw new Error('useReadAloud must be used inside <ReadAloudProvider>.');
  return context;
}
