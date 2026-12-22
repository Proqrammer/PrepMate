import * as subjectService from '../services/subject.service.js';

export const listSubjects = async (req, res) => {
  res.json({ subjects: await subjectService.listSubjects(req.user.id) });
};

export const createSubject = async (req, res) => {
  const subject = await subjectService.createSubject(req.user.id, req.validated.body);
  res.status(201).json({ subject });
};

export const getSubject = async (req, res) => {
  res.json(await subjectService.getSubjectDetails(req.user.id, req.validated.params.subjectId));
};

export const updateSubject = async (req, res) => {
  const subject = await subjectService.updateSubject(req.user.id, req.validated.params.subjectId, req.validated.body);
  res.json({ subject });
};

export const deleteSubject = async (req, res) => {
  await subjectService.deleteSubject(req.user.id, req.validated.params.subjectId);
  res.status(204).end();
};
