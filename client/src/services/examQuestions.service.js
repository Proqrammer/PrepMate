import api from './api';

/** Resolves to `{ examQuestions, sources }` (matches are refreshed on the server when stale). */
export async function listExamQuestions(subjectId, { signal } = {}) {
  const { data } = await api.get(`/subjects/${subjectId}/exam-questions`, { signal, timeout: 150_000 });
  return data;
}

export async function previewExamQuestions(subjectId, text) {
  const { data } = await api.post(`/subjects/${subjectId}/exam-questions/preview`, { text });
  return data.questions;
}

export async function addExamQuestions(subjectId, text) {
  const { data } = await api.post(`/subjects/${subjectId}/exam-questions`, { text }, { timeout: 150_000 });
  return data.examQuestions;
}

/** Upload exam-question files (field `files`); resolves to `{ materials, examQuestions, found }`. */
export async function uploadExamQuestionFiles(subjectId, files, { onProgress } = {}) {
  const form = new FormData();
  files.forEach((file) => form.append('files', file, file.name));
  const { data } = await api.post(`/subjects/${subjectId}/exam-questions/upload`, form, {
    timeout: 5 * 60_000,
    onUploadProgress: (event) => {
      if (onProgress && event.total) onProgress(Math.round((event.loaded / event.total) * 100));
    },
  });
  return data;
}

export async function rematchExamQuestions(subjectId) {
  const { data } = await api.post(`/subjects/${subjectId}/exam-questions/rematch`, null, { timeout: 150_000 });
  return data;
}

/** `source`: a material id, 'pasted', or undefined for all of the subject's exam questions. */
export async function deleteExamQuestionList(subjectId, source) {
  await api.delete(`/subjects/${subjectId}/exam-questions`, { params: source ? { source } : {} });
}

export async function updateExamQuestion(examQuestionId, changes) {
  const { data } = await api.patch(`/exam-questions/${examQuestionId}`, changes);
  return data.examQuestion;
}

export async function deleteExamQuestion(examQuestionId) {
  await api.delete(`/exam-questions/${examQuestionId}`);
}

/** Self-test: resolves to `{ result: { score, feedback, modelAnswer }, examQuestion }`. */
export async function gradeExamAnswer(examQuestionId, answer, { saveAnswer = false } = {}) {
  const { data } = await api.post(`/exam-questions/${examQuestionId}/grade`, { answer, saveAnswer }, { timeout: 150_000 });
  return data;
}

/** role: 'material' (its questions stay, with their answers) | 'exam_questions'. Resolves to `{ material, examQuestionCount }`. */
export async function setMaterialRole(materialId, role) {
  const { data } = await api.patch(`/materials/${materialId}/role`, { role, ...(role === 'material' && { keepQuestions: true }) }, { timeout: 150_000 });
  return data;
}
