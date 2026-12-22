import { Router } from 'express';
import * as admin from '../controllers/admin.controller.js';
import * as backup from '../controllers/backup.controller.js';
import { requireAuth } from '../middlewares/auth.js';
import { requireAdmin } from '../middlewares/requireAdmin.js';
import { validate } from '../middlewares/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { auditLogSchema, backupParamsSchema, listUsersSchema, userParamsSchema } from '../validations/admin.validation.js';

/** Admin panel API (W3 #14), mounted at /admin. 401 without a session, 403 FORBIDDEN for non-admins. */
const router = Router();
const guard = [requireAuth, requireAdmin];

router.get('/overview', ...guard, asyncHandler(admin.overview));
router.get('/failures', ...guard, asyncHandler(admin.failures));
router.get('/users', ...guard, validate(listUsersSchema), asyncHandler(admin.listUsers));
router.post('/users/:userId/disable', ...guard, validate(userParamsSchema), asyncHandler(admin.disableUser));
router.post('/users/:userId/enable', ...guard, validate(userParamsSchema), asyncHandler(admin.enableUser));
router.get('/system', ...guard, asyncHandler(admin.system));
router.get('/audit-log', ...guard, validate(auditLogSchema), asyncHandler(admin.auditLog));

router.get('/backups', ...guard, asyncHandler(backup.list));
router.post('/backups', ...guard, asyncHandler(backup.create));
router.post('/backups/:name/restore', ...guard, validate(backupParamsSchema), asyncHandler(backup.restore));

export default router;
