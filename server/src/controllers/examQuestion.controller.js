import { removeUploadedFiles } from '../middlewares/upload.js';
import * as service from '../services/examQuestion.service.js';
import { assertSubjectOwned } from '../services/subject.service.js';
import { ApiError } from '../utils/ApiError.js';

export const list = async (req, res) => {
  res.json(await service.listExamQuestions(req.user.id, req.validated.params.subjectId));
};

export const rematch = async (req, res) => {
  res.json(await service.rematchExamQuestions(req.user.id, req.validated.params.subjectId));
};

export const addFromText = async (req, res) => {
  const examQuestions = await service.addExamQuestionsFromText(req.user.id, req.validated.params.subjectId, req.validated.body.text);
  res.status(201).json({ examQuestions });
};

export const preview = async (req, res) => {
  await assertSubjectOwned(req.user.id, req.validated.params.subjectId);
  res.json({ questions: service.previewExamQuestions(req.validated.body.text) });
};

export const upload = async (req, res) => {
  const files = req.files ?? [];
  let result;
  try {
    if (!files.length) throw ApiError.badRequest('Choose a file with your exam questions (field "files")');
    result = await service.importExamQuestionFiles(req.user.id, req.validated.params.subjectId, files);
  } finally {
    // Privacy: like other uploads, the original file never outlives the request.
    await removeUploadedFiles(files);
  }
  res.status(201).json({
    materials: result.materials,
    examQuestions: result.examQuestions,
    found: result.results.map((r) => ({ material: String(r.material._id), count: r.found })),
  });
};

export const removeMany = async (req, res) => {
  await service.deleteExamQuestions(req.user.id, req.validated.params.subjectId, req.validated.query);
  res.status(204).end();
};

export const get = async (req, res) => {
  res.json({ examQuestion: await service.getExamQuestion(req.user.id, req.validated.params.examQuestionId) });
};

export const update = async (req, res) => {
  res.json({ examQuestion: await service.updateExamQuestion(req.user.id, req.validated.params.examQuestionId, req.validated.body) });
};

export const remove = async (req, res) => {
  await service.deleteExamQuestion(req.user.id, req.validated.params.examQuestionId);
  res.status(204).end();
};

export const grade = async (req, res) => {
  res.json(await service.gradeExamAnswer(req.user.id, req.validated.params.examQuestionId, { ...req.validated.body, language: req.interfaceLanguage }));
};

export const setRole = async (req, res) => {
  const { material, examQuestionCount } = await service.setMaterialRole(req.user.id, req.validated.params.materialId, req.validated.body.role, {
    keepQuestions: req.validated.body.keepQuestions,
  });
  res.json({ material, examQuestionCount });
};
