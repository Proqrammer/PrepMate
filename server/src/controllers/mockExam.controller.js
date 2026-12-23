import * as mockExamService from '../services/mockExam.service.js';

const { serializeMockExam } = mockExamService;

export const createMockExam = async (req, res) => {
  const mockExam = await mockExamService.createMockExam(
    req.user.id,
    req.validated.params.subjectId,
    req.validated.body,
  );
  res.status(201).json({ mockExam: serializeMockExam(mockExam) });
};

export const listMockExams = async (req, res) => {
  res.json({ mockExams: await mockExamService.listMockExams(req.user.id, req.validated.params.subjectId) });
};

export const getMockExam = async (req, res) => {
  const mockExam = await mockExamService.getMockExamFresh(req.user.id, req.validated.params.mockExamId);
  res.json({ mockExam: serializeMockExam(mockExam) });
};

export const answer = async (req, res) => {
  const { index } = req.validated.body;
  const mockExam = await mockExamService.answerItem(req.user.id, req.validated.params.mockExamId, { ...req.validated.body, language: req.interfaceLanguage });
  const serialized = serializeMockExam(mockExam);
  res.json({ item: serialized.items[index], mockExam: serialized });
};

export const finish = async (req, res) => {
  const mockExam = await mockExamService.finishMockExam(req.user.id, req.validated.params.mockExamId, { localAi: true, language: req.interfaceLanguage });
  res.json({ mockExam: serializeMockExam(mockExam) });
};
