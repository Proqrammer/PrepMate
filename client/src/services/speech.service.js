import api from './api';

/** Natural read-aloud voices, made by the PrepMate server (free, nothing leaves that computer). */

/** Best voice of each language first; empty when the voices are not installed. */
export async function listNaturalVoices({ signal } = {}) {
  const { data } = await api.get('/speech/voices', { signal });
  return data.voices.map((voice) => ({ ...voice, mp3: data.mp3 }));
}

/** Reading starts: the server loads the models of these voices in advance. */
export const warmVoices = (voiceIds) => api.post('/speech/warm', { voiceIds });

/** One sentence → WAV blob. */
export async function makeSpeech(voiceId, text, { signal } = {}) {
  const { data } = await api.post('/speech', { voiceId, text }, { responseType: 'blob', signal });
  return data;
}

/** A whole text as one MP3: start → { id, done, total, status }, ask for the state, fetch the file. */
export async function startMp3(parts, { signal } = {}) {
  const { data } = await api.post('/speech/mp3', { parts }, { signal });
  return data.job;
}
export async function getMp3(id, { signal } = {}) {
  const { data } = await api.get(`/speech/mp3/${id}`, { signal });
  return data.job;
}
export async function fetchMp3(id, { signal } = {}) {
  const { data } = await api.get(`/speech/mp3/${id}/file`, { responseType: 'blob', timeout: 120_000, signal });
  return data;
}
export const cancelMp3 = (id) => api.delete(`/speech/mp3/${id}`);
