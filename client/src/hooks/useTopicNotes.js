import { useCallback, useMemo } from 'react';
import { useFetch } from '@/hooks/useAsync';
import {
  addHighlight as addHighlightRequest,
  deleteTopicNote,
  listTopicNotes,
  removeHighlight as removeHighlightRequest,
  saveTopicNote,
  updateHighlight,
} from '@/services/notes.service';

/**
 * Personal notes and highlights of a subject (feature #5). Notes with `topic: null` were written
 * for a topic that no later generation produced again ("from an earlier version").
 */
export function useTopicNotes(subjectId) {
  const fetcher = useCallback((signal) => listTopicNotes(subjectId, { signal }), [subjectId]);
  const state = useFetch(fetcher);
  const { setData } = state;
  const notes = useMemo(() => state.data ?? [], [state.data]);
  const byTopic = useMemo(() => new Map(notes.filter((n) => n.topic).map((n) => [n.topic, n])), [notes]);
  const orphans = useMemo(() => notes.filter((n) => !n.topic), [notes]);

  /** Replaces (or removes, when `note` is null) the note of a topic in local state. */
  const putNote = useCallback(
    (topicId, note) =>
      setData((current = []) => {
        const rest = current.filter((n) => n.topic !== topicId);
        return note ? [...rest, note] : rest;
      }),
    [setData],
  );

  const saveNote = useCallback(
    async (topicId, body) => {
      const note = await saveTopicNote(topicId, body);
      putNote(topicId, note);
      return note;
    },
    [putNote],
  );

  const addHighlight = useCallback(
    async (topicId, anchor, color) => {
      const { note } = await addHighlightRequest(topicId, { ...anchor, color });
      putNote(topicId, note);
      return note;
    },
    [putNote],
  );

  const recolorHighlight = useCallback(
    async (topicId, highlightId, color) => putNote(topicId, await updateHighlight(topicId, highlightId, color)),
    [putNote],
  );

  const removeHighlight = useCallback(
    async (topicId, highlightId) => putNote(topicId, await removeHighlightRequest(topicId, highlightId)),
    [putNote],
  );

  const deleteNote = useCallback(
    async (noteId) => {
      await deleteTopicNote(noteId);
      setData((current = []) => current.filter((n) => n.id !== noteId));
    },
    [setData],
  );

  return {
    loading: state.initialLoading,
    error: state.error,
    reload: state.reload,
    notes,
    noteFor: (topicId) => byTopic.get(topicId) ?? null,
    orphans,
    saveNote,
    addHighlight,
    recolorHighlight,
    removeHighlight,
    deleteNote,
  };
}
