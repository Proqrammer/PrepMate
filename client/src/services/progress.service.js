import api from './api';

/** The student's IANA time zone, so "today" and activity days follow their calendar. */
export function timeZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

/** Readiness, mastery per topic, mock trend, plan, activity and recommendations of one subject. */
export async function getSubjectProgress(subjectId, { signal } = {}) {
  const { data } = await api.get(`/subjects/${subjectId}/progress`, { params: { tz: timeZone() }, signal });
  return data.progress;
}

/** Compact readiness of every subject, nearest exam first. */
export async function getProgressOverview({ signal } = {}) {
  const { data } = await api.get('/progress/overview', { params: { tz: timeZone() }, signal });
  return data.subjects;
}

/** Per-topic mastery: `{ topics, summary }`. */
export async function getMastery(subjectId, { signal } = {}) {
  const { data } = await api.get(`/subjects/${subjectId}/mastery`, { signal });
  return data;
}

/** Unresolved mistakes across mock exams and self-checks: `{ mistakes, total, inBankCount }`. */
export async function getSubjectMistakes(subjectId, { signal } = {}) {
  const { data } = await api.get(`/subjects/${subjectId}/mistakes`, { signal });
  return data;
}

/**
 * Records a self-check in the Questions tab: `{ selectedOptionIndex }` for multiple choice (checked
 * on the server) or `{ selfAssessment: 'knew' | 'partly' | 'missed' }` for an open question.
 */
export async function recordAttempt(questionId, body) {
  const { data } = await api.post(`/questions/${questionId}/attempts`, body);
  return data.attempt;
}

export async function getPlanProgress(subjectId, { signal } = {}) {
  const { data } = await api.get(`/subjects/${subjectId}/plan/progress`, { signal });
  return data.progress;
}

export async function setPlanTask(subjectId, { planVersion, key, done }) {
  const { data } = await api.post(`/subjects/${subjectId}/plan/progress`, { planVersion, key, done });
  return data.progress;
}

export async function importPlanTicks(subjectId, { planVersion, keys }) {
  const { data } = await api.post(`/subjects/${subjectId}/plan/progress/import`, { planVersion, keys });
  return data.progress;
}
