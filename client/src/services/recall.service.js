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

/** `ticked`: indexes of the ideas that were in the answer; `self`: 'none' | 'part' | 'full' without ideas. Resolves to `{ question, result, returnsIn, dayFinished }`. */
export async function saveAttempt(questionId, { answer, ticked, self }) {
  const { data } = await api.post(`/recall/questions/${questionId}/attempts`, { answer, ticked, self, tz: timeZone() });
  return data;
}

/** What is still open the day before the exam: `{ course, open, gaps, weakTopics, topicCount }`. */
export async function getLastDay(subjectId, { signal } = {}) {
  const { data } = await api.get(`/subjects/${subjectId}/recall/last-day`, { params: { tz: timeZone() }, signal, timeout: 150_000 });
  return data;
}

/** Ways to answer without typing that this server offers: `{ voice, photo }`. */
export async function getAnswerTools({ signal } = {}) {
  const { data } = await api.get('/recall/tools', { signal });
  return data;
}

/** `kind`: 'speech' (a recording) | 'photo' (handwriting). Resolves to the text. */
export async function readAnswer(kind, blob, { signal } = {}) {
  const form = new FormData();
  form.append('file', blob, kind === 'photo' ? 'answer.jpg' : 'answer.webm');
  const { data } = await api.post(`/recall/${kind}`, form, { signal, timeout: 5 * 60_000 });
  return data.text;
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
