import { Router } from 'express';
import { requireAuth } from '../middlewares/auth.js';
import { interfaceLanguage } from '../middlewares/interfaceLanguage.js';
import authRoutes from './auth.routes.js';
import flashcardRoutes from './flashcard.routes.js';
import progressRoutes from './progress.routes.js';
import resourceRoutes from './resource.routes.js';
import examQuestionRoutes from './examQuestion.routes.js';
import searchRoutes from './search.routes.js';
import studyToolsRoutes from './studyTools.routes.js';
import notesRoutes from './notes.routes.js';
import subjectRoutes from './subject.routes.js';
import groupRoutes from './groups.routes.js';
import adminRoutes from './admin.routes.js';
import authEmailRoutes from './authEmail.routes.js'; // R3-B
import calendarRoutes from './calendar.routes.js'; // R3-A
import studyAidsRoutes from './studyAids.routes.js'; // R3-A
import localAiRoutes from './localAi.routes.js'; // R3-C
import speechRoutes from './speech.routes.js';
import chatRoutes from './chat.routes.js';
import recallRoutes from './recall.routes.js';
import shareRoutes from './share.routes.js';
import pushRoutes from './push.routes.js';

const router = Router();

router.use(interfaceLanguage); // the app's own sentences in the language of the interface

router.get('/health', (_req, res) => {
  res.json({ status: 'ok' });
});

router.use('/auth', authRoutes);
router.use(authEmailRoutes); // R3-B: /auth/forgot-password …, /site-info, /admin/outbox
router.use('/subjects', requireAuth, subjectRoutes);
router.use(resourceRoutes);
router.use(flashcardRoutes);
router.use(progressRoutes);
router.use(examQuestionRoutes);
router.use(searchRoutes);
router.use(studyToolsRoutes);
router.use(notesRoutes);
router.use(groupRoutes);
router.use(calendarRoutes); // R3-A: .ics downloads, /calendar/feeds, public /calendar/<token>.ics
router.use(studyAidsRoutes); // R3-A: cheat sheet, concept map
router.use(localAiRoutes); // R3-C: /local-ai/status|test, /subjects/:id/local-ai…, /subjects/:id/translations
router.use(speechRoutes); // /speech, /speech/voices: natural voices for read-aloud
router.use(chatRoutes); // /subjects/:id/chat: questions answered from the materials
router.use(recallRoutes); // /recall/…, /subjects/:id/recall…: answering exam questions from memory
router.use(shareRoutes); // /subjects/:id/share, public /shared-lists/<token>
router.use(pushRoutes); // /push/…: notifications while the app is closed
router.use('/admin', adminRoutes);

export default router;
