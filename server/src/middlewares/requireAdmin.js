import { User } from '../models/index.js';
import { roleForUser } from '../services/access.service.js';
import { ApiError } from '../utils/ApiError.js';

/**
 * W3 (#14): after requireAuth. Admin endpoints answer 403 FORBIDDEN to everyone else (unlike
 * owner-scoped resources, whose existence is hidden with 404). The role is re-checked against the
 * database and ADMIN_EMAILS on every request, so removing an email takes effect immediately.
 */
export const requireAdmin = async (req, _res, next) => {
  try {
    const user = await User.findById(req.user.id, { email: 1, emailVerified: 1, role: 1, disabled: 1 }).lean();
    if (!user) return next(ApiError.unauthorized('Account no longer exists'));
    if (user.disabled || user.role !== 'admin' || roleForUser(user) !== 'admin') {
      return next(new ApiError(403, 'Administrator access required', 'FORBIDDEN'));
    }
    req.admin = { id: String(user._id), email: user.email };
    return next();
  } catch (err) {
    return next(err);
  }
};
