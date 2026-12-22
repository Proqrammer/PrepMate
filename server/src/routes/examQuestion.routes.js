import { Router } from 'express';
import * as examQuestions from '../controllers/examQuestion.controller.js';
import { ensureSubjectOwned } from '../controllers/material.controller.js';
import { requireAuth } from '../middlewares/auth.js';
import { uploadMaterials } from '../middlewares/upload.js';
import { validate } from '../middlewares/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  addExamQuestionsSchema,
  deleteExamQuestionsSchema,
  examQuestionParamsSchema,
  gradeExamAnswerSchema,
  materialRoleSchema,
  previewExamQuestionsSchema,
  subjectExamQuestionsSchema,
  updateExamQuestionSchema,
} from '../validations/examQuestion.validation.js';

/**
 * Official exam-question lists: parsed questions mapped to topics with answer outlines.
 * Auth is applied per route so unknown paths still fall through to the 404 handler.
 */
const router = Router();
const base = '/subjects/:subjectId/exam-questions';

router.get(base, requireAuth, validate(subjectExamQuestionsSchema), asyncHandler(examQuestions.list));
router.post(base, requireAuth, validate(addExamQuestionsSchema), asyncHandler(examQuestions.addFromText));
router.delete(base, requireAuth, validate(deleteExamQuestionsSchema), asyncHandler(examQuestions.removeMany));
router.post(`${base}/preview`, requireAuth, validate(previewExamQuestionsSchema), asyncHandler(examQuestions.preview));
router.post(`${base}/rematch`, requireAuth, validate(subjectExamQuestionsSchema), asyncHandler(examQuestions.rematch));
router.post(
  `${base}/upload`,
  requireAuth,
  validate(subjectExamQuestionsSchema),
  asyncHandler(ensureSubjectOwned),
  uploadMaterials,
  asyncHandler(examQuestions.upload),
);

router.get('/exam-questions/:examQuestionId', requireAuth, validate(examQuestionParamsSchema), asyncHandler(examQuestions.get));
router.patch('/exam-questions/:examQuestionId', requireAuth, validate(updateExamQuestionSchema), asyncHandler(examQuestions.update));
router.delete('/exam-questions/:examQuestionId', requireAuth, validate(examQuestionParamsSchema), asyncHandler(examQuestions.remove));
router.post('/exam-questions/:examQuestionId/grade', requireAuth, validate(gradeExamAnswerSchema), asyncHandler(examQuestions.grade));

router.patch('/materials/:materialId/role', requireAuth, validate(materialRoleSchema), asyncHandler(examQuestions.setRole));

export default router;
