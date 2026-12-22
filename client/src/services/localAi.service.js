import api from './api';

/** R3-C: optional free local AI (Ollama on this computer). */

export async function getLocalAiStatus({ refresh = false, signal } = {}) {
  const { data } = await api.get('/local-ai/status', { params: refresh ? { refresh: 'true' } : undefined, signal });
  return data.localAi;
}

/** Translates one test sentence; the first call can take a minute while the model loads. */
export async function testLocalAi(language) {
  const { data } = await api.post('/local-ai/test', language ? { language } : {}, { timeout: 330_000 });
  return data.test;
}

export async function getSubjectLocalAi(subjectId, { signal } = {}) {
  const { data } = await api.get(`/subjects/${subjectId}/local-ai`, { signal });
  return data.localAi;
}

export async function updateSubjectLocalAi(subjectId, changes) {
  const { data } = await api.patch(`/subjects/${subjectId}/local-ai`, changes);
  return data.settings;
}

export async function startLocalAiRun(subjectId) {
  const { data } = await api.post(`/subjects/${subjectId}/local-ai/run`);
  return data.run;
}

export async function skipLocalAiRun(subjectId) {
  const { data } = await api.post(`/subjects/${subjectId}/local-ai/skip`);
  return data.run;
}

/** → { language, languageName, translations: [{ topicId, title, summary, explanation, keyPoints, keyTerms, simple, has, stale }] } */
export async function listTranslations(subjectId, { signal } = {}) {
  const { data } = await api.get(`/subjects/${subjectId}/translations`, { signal });
  return data;
}
