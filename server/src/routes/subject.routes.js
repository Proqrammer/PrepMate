import { Router } from 'express';
import * as content from '../controllers/content.controller.js';
import * as materials from '../controllers/material.controller.js';
import * as mockExams from '../controllers/mockExam.controller.js';
import * as subjects from '../controllers/subject.controller.js';
import { uploadCoverFile, uploadMaterials } from '../middlewares/upload.js';
import { validate } from '../middlewares/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { generateSchema, getPlanSchema, listQuestionsSchema } from '../validations/content.validation.js';
import { createMockExamSchema } from '../validations/mockExam.validation.js';
import { createSubjectSchema, subjectParamsSchema, updateSubjectSchema } from '../validations/subject.validation.js';

const router = Router();
const withSubject = validate(subjectParamsSchema);

router.get('/', asyncHandler(subjects.listSubjects));
router.post('/', validate(createSubjectSchema), asyncHandler(subjects.createSubject));

router.get('/:subjectId', withSubject, asyncHandler(subjects.getSubject));
router.patch('/:subjectId', validate(updateSubjectSchema), asyncHandler(subjects.updateSubject));
router.delete('/:subjectId', withSubject, asyncHandler(subjects.deleteSubject));

router.get('/:subjectId/cover', withSubject, asyncHandler(subjects.showCover));
router.post('/:subjectId/cover', withSubject, asyncHandler(subjects.ensureSubjectOwned), uploadCoverFile, asyncHandler(subjects.uploadCover));

router.get('/:subjectId/materials', withSubject, asyncHandler(materials.listMaterials));
router.post(
  '/:subjectId/materials',
  withSubject,
  asyncHandler(materials.ensureSubjectOwned),
  uploadMaterials,
  asyncHandler(materials.uploadMaterials),
);

router.post('/:subjectId/generate', validate(generateSchema), asyncHandler(content.generate));
router.get('/:subjectId/topics', withSubject, asyncHandler(content.listTopics));
router.get('/:subjectId/questions', validate(listQuestionsSchema), asyncHandler(content.listQuestions));
router.get('/:subjectId/plan', validate(getPlanSchema), asyncHandler(content.getPlan));

router.get('/:subjectId/mock-exams', withSubject, asyncHandler(mockExams.listMockExams));
router.post('/:subjectId/mock-exams', validate(createMockExamSchema), asyncHandler(mockExams.createMockExam));

export default router;
