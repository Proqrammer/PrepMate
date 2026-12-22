import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { env } from '../config/env.js';
import * as groups from '../controllers/groups.controller.js';
import { requireAuth } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import * as v from '../validations/groups.validation.js';

/**
 * Study groups, shared question sets, practice runs and quiz rooms (W3 #13).
 * Auth per route so unknown paths still reach the 404 handler.
 */
const router = Router();

// Invite codes: IP-based limit on top of the per-user failure budget in services/groups/inviteGuard.js.
const inviteLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 60,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skip: () => env.isTest,
  handler: (_req, _res, next) => next(new ApiError(429, 'Too many invite attempts. Please wait a few minutes.', 'RATE_LIMITED')),
});

// Room polling is exempt from the general per-IP API limiter (a class behind one NAT polls every 2 s);
// it gets its own per-user limit instead (≈ 2 requests per second sustained).
const roomPollLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 120,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  keyGenerator: (req) => `user:${req.user?.id ?? 'anonymous'}`,
  skip: () => env.isTest,
  handler: (_req, _res, next) => next(new ApiError(429, 'Polling too fast. Please slow down.', 'RATE_LIMITED')),
});

const auth = requireAuth;
const h = asyncHandler;

router.get('/groups', auth, h(groups.listGroups));
router.post('/groups', auth, validate(v.createGroupSchema), h(groups.createGroup));
router.get('/groups/:groupId', auth, validate(v.groupParamsSchema), h(groups.getGroup));
router.patch('/groups/:groupId', auth, validate(v.updateGroupSchema), h(groups.updateGroup));
router.delete('/groups/:groupId', auth, validate(v.groupParamsSchema), h(groups.deleteGroup));
router.post('/groups/:groupId/invite', auth, validate(v.inviteSchema), h(groups.createInvite));
router.delete('/groups/:groupId/invite', auth, validate(v.groupParamsSchema), h(groups.revokeInvite));
router.post('/groups/:groupId/leave', auth, validate(v.groupParamsSchema), h(groups.leaveGroup));
router.delete('/groups/:groupId/members/:userId', auth, validate(v.memberParamsSchema), h(groups.removeMember));
router.post('/groups/:groupId/transfer', auth, validate(v.transferSchema), h(groups.transferOwnership));
router.patch('/groups/:groupId/me', auth, validate(v.membershipSchema), h(groups.updateMembership));
router.get('/groups/:groupId/leaderboard', auth, validate(v.groupParamsSchema), h(groups.leaderboard));

router.get('/invites/:code', auth, inviteLimiter, validate(v.inviteCodeSchema), h(groups.previewInvite));
router.post('/invites/:code/join', auth, inviteLimiter, validate(v.inviteCodeSchema), h(groups.joinByInvite));

router.get('/groups/:groupId/sets', auth, validate(v.groupParamsSchema), h(groups.listSets));
router.post('/groups/:groupId/sets', auth, validate(v.shareSetSchema), h(groups.shareSet));
router.get('/shared-sets/:setId', auth, validate(v.setParamsSchema), h(groups.getSet));
router.delete('/shared-sets/:setId', auth, validate(v.setParamsSchema), h(groups.deleteSet));
router.post('/shared-sets/:setId/copy', auth, validate(v.copySetSchema), h(groups.copySet));
router.get('/shared-sets/:setId/attempts', auth, validate(v.setParamsSchema), h(groups.listAttempts));
router.post('/shared-sets/:setId/attempts', auth, validate(v.startAttemptSchema), h(groups.startAttempt));
router.get('/set-attempts/:attemptId', auth, validate(v.attemptParamsSchema), h(groups.getAttempt));
router.post('/set-attempts/:attemptId/answers', auth, validate(v.attemptAnswerSchema), h(groups.answerAttempt));
router.post('/set-attempts/:attemptId/finish', auth, validate(v.attemptParamsSchema), h(groups.finishAttempt));

router.get('/groups/:groupId/rooms', auth, validate(v.groupParamsSchema), h(groups.listRooms));
router.post('/groups/:groupId/rooms', auth, validate(v.createRoomSchema), h(groups.createRoom));
router.get('/rooms/:roomId', auth, roomPollLimiter, validate(v.roomStateSchema), h(groups.roomState));
router.post('/rooms/:roomId/join', auth, validate(v.roomParamsSchema), h(groups.joinRoom));
router.post('/rooms/:roomId/start', auth, validate(v.roomParamsSchema), h(groups.startRoom));
router.post('/rooms/:roomId/answer', auth, validate(v.roomAnswerSchema), h(groups.answerRoom));
router.post('/rooms/:roomId/next', auth, validate(v.roomNextSchema), h(groups.nextRoom));
router.post('/rooms/:roomId/close', auth, validate(v.roomParamsSchema), h(groups.closeRoom));

export default router;
