import * as service from '../services/recall.service.js';
import { countEvents } from '../services/usageEvents.service.js';

export const today = async (req, res) => {
  res.json(await service.getToday(req.user.id, req.validated.query));
};

export const courses = async (req, res) => {
  res.json({ courses: await service.listCourses(req.user.id, req.validated.query) });
};

export const course = async (req, res) => {
  res.json(await service.getCourse(req.user.id, req.validated.params.subjectId, req.validated.query));
};

export const question = async (req, res) => {
  res.json(await service.getQuestion(req.user.id, req.validated.params.questionId, req.validated.query));
};

export const answer = async (req, res) => {
  res.json(await service.saveAttempt(req.user.id, req.validated.params.questionId, req.validated.body));
};

export const plan = async (req, res) => {
  res.json({ plan: await service.savePlan(req.user.id, req.validated.body) });
};

export const suggestions = async (req, res) => {
  res.json({ suggestions: await service.getSuggestions(req.user.id, req.validated.params.subjectId) });
};

export const addQuestions = async (req, res) => {
  res.status(201).json({ questions: await service.addQuestions(req.user.id, req.validated.params.subjectId, req.validated.body) });
};

export const usageEvents = async (_req, res) => {
  res.json({ events: await countEvents() });
};
