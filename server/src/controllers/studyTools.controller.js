import * as preferences from '../services/preferences.service.js';
import * as sessions from '../services/studySession.service.js';
import { getToday } from '../services/today.service.js';

export const getPreferences = async (req, res) => {
  res.json({ preferences: await preferences.getPreferences(req.user.id) });
};

export const updatePreferences = async (req, res) => {
  res.json({ preferences: await preferences.updatePreferences(req.user.id, req.validated.body) });
};

export const createSession = async (req, res) => {
  const { session, duplicate } = await sessions.recordSession(req.user.id, req.validated.body);
  res.status(duplicate ? 200 : 201).json({ session, duplicate });
};

export const listSessions = async (req, res) => {
  res.json(await sessions.listSessions(req.user.id, req.validated.query));
};

export const deleteSession = async (req, res) => {
  await sessions.deleteSession(req.user.id, req.validated.params.sessionId);
  res.status(204).end();
};

export const today = async (req, res) => {
  res.json({ today: await getToday(req.user.id, req.validated.query) });
};
