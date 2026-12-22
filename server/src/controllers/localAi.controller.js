import { User } from '../models/index.js';
import * as enhancement from '../services/localAi/enhancement.service.js';
import { getLocalAiStatus, invalidateLocalAiStatus } from '../services/localAi/status.js';
import { runLocalAiTest } from '../services/localAi/tasks.js';

/** R3-C: optional free local AI (Ollama) — status, test, per-subject enhancement. */

export const status = async (req, res) => {
  const force = ['true', '1'].includes(req.validated.query?.refresh ?? '');
  if (force) invalidateLocalAiStatus();
  res.json({ localAi: await getLocalAiStatus({ force }) });
};

export const test = async (req, res) => {
  let language = req.validated.body?.language;
  if (!language) language = (await User.findById(req.user.id).select({ preferredLanguage: 1 }).lean())?.preferredLanguage || 'az';
  res.json({ test: await runLocalAiTest({ language }) });
};

export const getSubject = async (req, res) => {
  res.json({ localAi: await enhancement.getSubjectLocalAi(req.user.id, req.validated.params.subjectId) });
};

export const updateSettings = async (req, res) => {
  const settings = await enhancement.updateSubjectLocalAi(req.user.id, req.validated.params.subjectId, req.validated.body);
  res.json({ settings });
};

export const run = async (req, res) => {
  res.status(202).json({ run: await enhancement.requestEnhancement(req.user.id, req.validated.params.subjectId) });
};

export const skip = async (req, res) => {
  res.json({ run: await enhancement.skipEnhancement(req.user.id, req.validated.params.subjectId) });
};

export const translations = async (req, res) => {
  res.json(await enhancement.listTranslations(req.user.id, req.validated.params.subjectId));
};
