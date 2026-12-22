import api from './api';
import { getLanguage } from '@/i18n';

/** One question about a subject → { mode, found, answer, sources: [{ material, name, number, quote }] }. */
export async function askSubject(subjectId, { question, history, answerIn }, { signal } = {}) {
  const { data } = await api.post(`/subjects/${subjectId}/chat`, { question, history, answerIn, language: getLanguage() }, { signal, timeout: 200_000 });
  return data.reply;
}
