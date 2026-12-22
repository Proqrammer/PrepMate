import api from './api';

/** Notes editing (feature #5) and export (#9a). */

/** `changes`: { title?, summary?, explanation?, keyPoints?, keyTerms?, examples?, reset?, baseUpdatedAt? } */
export async function updateTopic(topicId, changes) {
  const { data } = await api.patch(`/topics/${topicId}`, changes);
  return data.topic;
}

export async function reorderTopics(subjectId, topicIds) {
  const { data } = await api.put(`/subjects/${subjectId}/topics/order`, { topicIds });
  return data.topics;
}

export async function listTopicNotes(subjectId, { signal } = {}) {
  const { data } = await api.get(`/subjects/${subjectId}/topic-notes`, { signal });
  return data.notes;
}

/** Resolves to the saved note, or `null` when an empty note was removed. */
export async function saveTopicNote(topicId, body) {
  const { data } = await api.put(`/topics/${topicId}/note`, { body });
  return data.note;
}

export async function addHighlight(topicId, { exact, prefix, suffix, color }) {
  const { data } = await api.post(`/topics/${topicId}/highlights`, { exact, prefix, suffix, color });
  return data;
}

export async function updateHighlight(topicId, highlightId, color) {
  const { data } = await api.patch(`/topics/${topicId}/highlights/${highlightId}`, { color });
  return data.note;
}

export async function removeHighlight(topicId, highlightId) {
  const { data } = await api.delete(`/topics/${topicId}/highlights/${highlightId}`);
  return data.note;
}

export async function deleteTopicNote(noteId) {
  await api.delete(`/topic-notes/${noteId}`);
}

const filenameFrom = (header, fallback) => /filename="([^"]+)"/.exec(header ?? '')?.[1] ?? fallback;

/**
 * Downloads the subject's notes as Markdown (server-side export).
 * options: { topicIds?: string[], glossary, questions, answers, examQuestions, personal }
 */
export async function downloadNotesMarkdown(subjectId, { topicIds = [], ...flags } = {}) {
  const params = { ...Object.fromEntries(Object.entries(flags).map(([k, v]) => [k, String(Boolean(v))])) };
  if (topicIds.length) params.topicIds = topicIds.join(',');
  const response = await api.get(`/subjects/${subjectId}/export/markdown`, { params, responseType: 'blob', timeout: 120_000 });
  const filename = filenameFrom(response.headers['content-disposition'], 'notes.md');
  const href = URL.createObjectURL(response.data);
  const link = document.createElement('a');
  link.href = href;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
  return filename;
}
