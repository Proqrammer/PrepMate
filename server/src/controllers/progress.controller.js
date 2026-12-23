import * as mastery from '../services/mastery.service.js';
import * as mistakes from '../services/mistakes.service.js';
import * as planProgress from '../services/planProgress.service.js';
import * as progress from '../services/progress.service.js';

export const getSubjectProgress = async (req, res) => {
  const { subjectId } = req.validated.params;
  res.json({ progress: await progress.getSubjectProgress(req.user.id, subjectId, req.validated.query) });
};

export const getOverview = async (req, res) => {
  res.json({ subjects: await progress.getProgressOverview(req.user.id, req.validated.query) });
};

export const getSubjectMastery = async (req, res) => {
  const { topics, summary } = await mastery.getSubjectMastery(req.user.id, req.validated.params.subjectId);
  res.json({ topics, summary });
};

export const getSubjectMistakes = async (req, res) => {
  res.json(await mistakes.getSubjectMistakes(req.user.id, req.validated.params.subjectId));
};

export const recordAttempt = async (req, res) => {
  const { attempt, correct } = await progress.recordAttempt(req.user.id, req.validated.params.questionId, req.validated.body);
  res.status(201).json({ attempt: { ...attempt.toJSON(), correct } });
};

export const getPlanProgress = async (req, res) => {
  res.json({ progress: await planProgress.getPlanProgress(req.user.id, req.validated.params.subjectId) });
};

export const setPlanTask = async (req, res) => {
  res.json({ progress: await planProgress.setPlanTask(req.user.id, req.validated.params.subjectId, req.validated.body) });
};

export const importPlanTicks = async (req, res) => {
  res.json({ progress: await planProgress.importPlanTicks(req.user.id, req.validated.params.subjectId, req.validated.body) });
};
