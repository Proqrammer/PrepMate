import api from './api';
import { timeZone } from './progress.service';

export async function listTopics(subjectId, { signal } = {}) {
  const { data } = await api.get(`/subjects/${subjectId}/topics`, { signal });
  return data.topics;
}

export async function getTopic(topicId, { signal } = {}) {
  const { data } = await api.get(`/topics/${topicId}`, { signal });
  return data.topic;
}

/** Optional filters: `{ topicId, type: 'mcq'|'open', likelihood: 'high'|'medium'|'low' }`. */
export async function listQuestions(subjectId, filters = {}, { signal } = {}) {
  const params = Object.fromEntries(Object.entries(filters).filter(([, value]) => Boolean(value)));
  const { data } = await api.get(`/subjects/${subjectId}/questions`, { params, signal });
  return data.questions;
}

/** Resolves to the study plan or `null` when none has been generated yet. */
export async function getStudyPlan(subjectId, { signal } = {}) {
  const { data } = await api.get(`/subjects/${subjectId}/plan`, { params: { tz: timeZone() }, signal });
  return data.plan ?? null;
}
