import { Router } from 'express';
import * as notes from '../controllers/notes.controller.js';
import { requireAuth } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  addHighlightSchema,
  exportMarkdownSchema,
  highlightParamsSchema,
  noteParamsSchema,
  reorderTopicsSchema,
  saveTopicNoteSchema,
  subjectNotesSchema,
  updateHighlightSchema,
  updateTopicSchema,
} from '../validations/notes.validation.js';

/** Notes editing (#5) and Markdown export (#9a). Owner-scoped in the service layer. */
const router = Router();

router.patch('/topics/:topicId', requireAuth, validate(updateTopicSchema), asyncHandler(notes.updateTopic));
router.put('/subjects/:subjectId/topics/order', requireAuth, validate(reorderTopicsSchema), asyncHandler(notes.reorderTopics));

router.get('/subjects/:subjectId/topic-notes', requireAuth, validate(subjectNotesSchema), asyncHandler(notes.listTopicNotes));
router.put('/topics/:topicId/note', requireAuth, validate(saveTopicNoteSchema), asyncHandler(notes.saveTopicNote));
router.post('/topics/:topicId/highlights', requireAuth, validate(addHighlightSchema), asyncHandler(notes.addHighlight));
router.patch(
  '/topics/:topicId/highlights/:highlightId',
  requireAuth,
  validate(updateHighlightSchema),
  asyncHandler(notes.updateHighlight),
);
router.delete(
  '/topics/:topicId/highlights/:highlightId',
  requireAuth,
  validate(highlightParamsSchema),
  asyncHandler(notes.removeHighlight),
);
router.delete('/topic-notes/:noteId', requireAuth, validate(noteParamsSchema), asyncHandler(notes.deleteTopicNote));

router.get('/subjects/:subjectId/export/markdown', requireAuth, validate(exportMarkdownSchema), asyncHandler(notes.exportMarkdown));

export default router;
