import { Router } from 'express';
import * as content from '../controllers/content.controller.js';
import * as materials from '../controllers/material.controller.js';
import * as mockExams from '../controllers/mockExam.controller.js';
import { requireAuth } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { jobParamsSchema, materialPageSchema, materialParamsSchema, topicParamsSchema } from '../validations/content.validation.js';
import { answerSchema, mockExamParamsSchema } from '../validations/mockExam.validation.js';

/**
 * Routes addressing a resource directly by its own id (ownership is checked in the services).
 * Auth is applied per route so unknown paths still fall through to the 404 handler.
 */
const router = Router();

router.delete('/materials/:materialId', requireAuth, validate(materialParamsSchema), asyncHandler(materials.deleteMaterial));
router.get('/materials/:materialId/pages/:number', requireAuth, validate(materialPageSchema), asyncHandler(materials.getPage));
router.get('/jobs/:jobId', requireAuth, validate(jobParamsSchema), asyncHandler(content.getJob));
router.get('/topics/:topicId', requireAuth, validate(topicParamsSchema), asyncHandler(content.getTopic));

router.get('/mock-exams/:mockExamId', requireAuth, validate(mockExamParamsSchema), asyncHandler(mockExams.getMockExam));
router.post('/mock-exams/:mockExamId/answers', requireAuth, validate(answerSchema), asyncHandler(mockExams.answer));
router.post('/mock-exams/:mockExamId/finish', requireAuth, validate(mockExamParamsSchema), asyncHandler(mockExams.finish));

export default router;
