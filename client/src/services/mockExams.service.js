import api from './api';

export async function listMockExams(subjectId, { signal } = {}) {
  const { data } = await api.get(`/subjects/${subjectId}/mock-exams`, { signal });
  return data.mockExams;
}

/**
 * mode: 'practice' (default) | 'exam' (timed, graded at the end); focus: 'weak' for a weak-topics mock;
 * timeLimitMinutes (exam mode only; the server suggests one when omitted).
 */
export async function createMockExam(subjectId, { questionCount, topicIds, mode, focus, timeLimitMinutes }) {
  const body = { questionCount };
  if (topicIds?.length) body.topicIds = topicIds;
  if (mode === 'exam') body.mode = 'exam';
  if (focus === 'weak' || focus === 'mistakes') body.focus = focus;
  if (mode === 'exam' && Number.isInteger(timeLimitMinutes)) body.timeLimitMinutes = timeLimitMinutes;
  const { data } = await api.post(`/subjects/${subjectId}/mock-exams`, body);
  return data.mockExam;
}

export async function getMockExam(mockExamId, { signal } = {}) {
  const { data } = await api.get(`/mock-exams/${mockExamId}`, { signal });
  return data.mockExam;
}

/**
 * Submit one answer. Open answers are scored on the server by comparing them with the model answer
 * (instant with the built-in engine; an optional server-side AI provider can take several seconds).
 */
export async function submitAnswer(mockExamId, { index, answer, selectedOptionIndex }) {
  const body = { index };
  if (typeof selectedOptionIndex === 'number') body.selectedOptionIndex = selectedOptionIndex;
  if (typeof answer === 'string') body.answer = answer;
  // Above the server's worst case when an optional AI provider grades (45 s per attempt, one retry,
  // plus backoff), so the browser never gives up on an answer the server is still grading.
  const { data } = await api.post(`/mock-exams/${mockExamId}/answers`, body, { timeout: 150_000 });
  return data; // { item, mockExam }
}

/** Exam mode: saves (or replaces) an answer without grading it; graded when the attempt is submitted. */
export async function saveExamAnswer(mockExamId, { index, answer, selectedOptionIndex }) {
  const body = { index };
  if (typeof selectedOptionIndex === 'number') body.selectedOptionIndex = selectedOptionIndex;
  if (typeof answer === 'string') body.answer = answer;
  const { data } = await api.post(`/mock-exams/${mockExamId}/answers`, body);
  return data; // { item, mockExam }
}

export async function finishMockExam(mockExamId) {
  // A timed exam: the local AI may grade the open answers for up to 40 s.
  const { data } = await api.post(`/mock-exams/${mockExamId}/finish`, null, { timeout: 90_000 });
  return data.mockExam;
}
