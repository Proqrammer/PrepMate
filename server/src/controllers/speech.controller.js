import { canMakeMp3, cancelMp3, getMp3, mp3File, startMp3 } from '../services/speech/mp3.service.js';
import { listVoices, speak as makeSpeech, warmUp } from '../services/speech/speech.service.js';

export const voices = async (_req, res) => {
  res.json({ voices: await listVoices(), mp3: canMakeMp3() });
};

/** Reading starts: models that load slowly get ready before their first sentence. */
export const warm = async (req, res) => {
  await warmUp(req.validated.body.voiceIds);
  res.status(204).end();
};

export const speak = async (req, res) => {
  const gone = new AbortController();
  res.on('close', () => gone.abort());
  const wav = await makeSpeech(req.user.id, req.validated.body, { signal: gone.signal });
  if (res.destroyed) return;
  res.set({ 'Content-Type': 'audio/wav', 'Cache-Control': 'no-store' }).send(wav);
};

export const createMp3 = async (req, res) => {
  res.status(202).json({ job: await startMp3(req.user.id, req.validated.body.parts) });
};

export const showMp3 = async (req, res) => {
  res.json({ job: getMp3(req.user.id, req.validated.params.id) });
};

export const sendMp3 = async (req, res) => {
  res.set('Cache-Control', 'no-store').type('audio/mpeg');
  res.sendFile(mp3File(req.user.id, req.validated.params.id), { cacheControl: false });
};

export const deleteMp3 = async (req, res) => {
  await cancelMp3(req.user.id, req.validated.params.id);
  res.status(204).end();
};
