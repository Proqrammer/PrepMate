import api from './api';
import { t } from '../i18n/core.js';

/** Resolves to `{ query, total, groups: [{ subject: { id, name }, results: [...] }] }`. */
export async function searchContent(q, { subjectId, limit, signal } = {}) {
  const params = { q };
  if (subjectId) params.subjectId = subjectId;
  if (limit) params.limit = limit;
  const { data } = await api.get('/search', { params, signal });
  return data;
}

/** Where a result opens: the topic's notes, the question in the bank, or the exam question. */
export function searchResultLink(result) {
  const base = `/subjects/${result.subjectId}`;
  if (result.type === 'topic') return `${base}?tab=notes&topic=${result.id}`;
  if (result.type === 'exam_question') return `${base}?tab=exam-questions&q=${result.id}`;
  return `${base}?tab=questions&question=${result.id}`;
}

export const SEARCH_TYPE_LABELS = { get topic() { return t('search.types.topic'); }, get question() { return t('search.types.question'); }, get exam_question() { return t('search.types.examQuestion'); } };
