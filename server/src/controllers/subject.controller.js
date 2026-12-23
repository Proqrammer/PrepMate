import * as subjectService from '../services/subject.service.js';
import { getCover, saveCover } from '../services/subjectCover.service.js';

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

export const ensureSubjectOwned = async (req, _res, next) => {
  await subjectService.assertSubjectOwned(req.user.id, req.validated.params.subjectId);
  next();
};

export const uploadCover = async (req, res) => {
  res.json({ subject: await saveCover(req.user.id, req.validated.params.subjectId, req.file?.buffer) });
};

/** The page asks with `?v=<subject.cover>`, which changes with the picture: the browser may keep it. */
export const showCover = async (req, res) => {
  const image = await getCover(req.user.id, req.validated.params.subjectId);
  res.set('Cache-Control', 'private, max-age=604800, immutable');
  res.type('webp').send(image);
};
