import * as contentService from '../services/content.service.js';

export const generate = async (req, res) => {
  const job = await contentService.startGeneration(
    req.user.id,
    req.validated.params.subjectId,
    req.validated.body.parts,
    { keepEdits: req.validated.body.keepEdits, tz: req.validated.body.tz },
  );
  res.status(202).json({ job });
};

export const getJob = async (req, res) => {
  res.json({ job: await contentService.getJob(req.user.id, req.validated.params.jobId) });
};

export const listTopics = async (req, res) => {
  res.json({ topics: await contentService.listTopics(req.user.id, req.validated.params.subjectId) });
};

export const getTopic = async (req, res) => {
  res.json({ topic: await contentService.getTopic(req.user.id, req.validated.params.topicId) });
};

export const listQuestions = async (req, res) => {
  const questions = await contentService.listQuestions(
    req.user.id,
    req.validated.params.subjectId,
    req.validated.query,
  );
  res.json({ questions });
};

export const getPlan = async (req, res) => {
  res.json({ plan: await contentService.getPlan(req.user.id, req.validated.params.subjectId, req.validated.query) });
};
