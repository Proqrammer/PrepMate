import api from './api';

/** Answering exam questions from memory: today's questions, the list of a course, attempts. */
const timeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

/** `{ course, courses, target, doneToday, next, remaining, plan }`; `subjectId` picks the course. */
export async function getRecallToday({ subjectId, signal } = {}) {
  const { data } = await api.get('/recall/today', { params: { subjectId: subjectId || undefined, tz: timeZone() }, signal, timeout: 150_000 });
  return data;
}

export async function listCourses({ signal } = {}) {
  const { data } = await api.get('/recall/courses', { params: { tz: timeZone() }, signal });
  return data.courses;
}

/** `{ course, questions }` */
export async function getCourseQuestions(subjectId, { signal } = {}) {
  const { data } = await api.get(`/subjects/${subjectId}/recall`, { params: { tz: timeZone() }, signal, timeout: 150_000 });
  return data;
}

/** `{ question, course }`, with the ideas to compare with. */
export async function getRecallQuestion(questionId, { signal } = {}) {
  const { data } = await api.get(`/recall/questions/${questionId}`, { params: { tz: timeZone() }, signal, timeout: 150_000 });
  return data;
}

/** `ticked`: indexes of the ideas that were in the answer. Resolves to `{ question, result, returnsIn, dayFinished }`. */
export async function saveAttempt(questionId, { answer, ticked }) {
  const { data } = await api.post(`/recall/questions/${questionId}/attempts`, { answer, ticked, tz: timeZone() });
  return data;
}

/** `when`: 'morning' | 'afterLectures' | 'evening' | null */
export async function saveRecallPlan(when) {
  const { data } = await api.put('/recall/plan', { when, tz: timeZone() });
  return data.plan;
}

export async function getSuggestions(subjectId, { signal } = {}) {
  const { data } = await api.get(`/subjects/${subjectId}/recall/suggestions`, { signal, timeout: 150_000 });
  return data.suggestions;
}

/** `items`: [{ text, group }], `origin`: 'suggested' | 'own' */
export async function addRecallQuestions(subjectId, items, origin) {
  const { data } = await api.post(`/subjects/${subjectId}/recall/questions`, { items, origin }, { timeout: 150_000 });
  return data.questions;
}
