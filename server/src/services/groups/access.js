import mongoose from 'mongoose';
import { StudyGroup, User } from '../../models/index.js';
import { ApiError } from '../../utils/ApiError.js';

export const groupNotFound = () => ApiError.notFound('Group not found');
export const notGroupOwner = () => new ApiError(403, 'Only the group owner can do this', 'NOT_GROUP_OWNER');

export const sameId = (a, b) => String(a) === String(b);
export const memberOf = (group, userId) => group.members.find((m) => sameId(m.user, userId)) ?? null;

/** Loads a group the user is a member of, or throws 404 (non-members never learn that it exists). */
export async function loadGroupForMember(userId, groupId, { lean = false } = {}) {
  const query = StudyGroup.findOne({ _id: groupId, 'members.user': userId });
  const group = lean ? await query.lean() : await query;
  if (!group) throw groupNotFound();
  return group;
}

/** Throws 404 unless the user is a member. Cheaper than loading the group. */
export async function assertMember(userId, groupId) {
  if (!(await StudyGroup.exists({ _id: groupId, 'members.user': userId }))) throw groupNotFound();
}

export function assertOwner(group, userId) {
  if (!sameId(group.owner, userId)) throw notGroupOwner();
}

/** Current display names of users (only names are ever shown to other members, never emails). */
export async function namesOf(userIds) {
  const ids = [...new Set(userIds.map(String))];
  if (!ids.length) return new Map();
  const users = await User.find({ _id: mongoose.trusted({ $in: ids }) }, { name: 1 }).lean();
  return new Map(users.map((u) => [String(u._id), u.name]));
}

export async function nameOf(userId) {
  const user = await User.findById(userId, { name: 1 }).lean();
  if (!user) throw ApiError.unauthorized('Account no longer exists');
  return user.name;
}
