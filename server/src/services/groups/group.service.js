/**
 * Study groups (W3 #13): create, invite links, join, leave, members, ownership, leaderboard.
 * Every read and write is member-scoped: non-members get 404, members get 403 for owner-only actions.
 */
import crypto from 'node:crypto';
import mongoose from 'mongoose';
import {
  FlashcardReview,
  MockExam,
  QuestionAttempt,
  QuizAnswer,
  QuizRoom,
  SetAttempt,
  SharedSet,
  StudyGroup,
  GROUP_MEMBER_LIMIT,
} from '../../models/index.js';
import { ApiError } from '../../utils/ApiError.js';
import { assertOwner, groupNotFound, loadGroupForMember, memberOf, nameOf, namesOf, sameId } from './access.js';
import { assertInviteAttemptsLeft, recordInviteFailure } from './inviteGuard.js';
import { ROOM_MAX_AGE_MS } from './quizRoom.service.js';

export const MAX_OWNED_GROUPS = 20;
export const MAX_MEMBERSHIPS = 50;
export const LEADERBOARD_DAYS = 7;

// No 0/O, 1/I/L: easy to read aloud and type. 31 symbols, 12 of them ≈ 59 bits of randomness.
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 12;

export function generateInviteCode() {
  const bytes = crypto.randomBytes(CODE_LENGTH * 2);
  let code = '';
  for (const byte of bytes) {
    // Rejection sampling keeps every symbol equally likely (31 symbols, 248 = 8 · 31).
    if (byte >= 248) continue;
    code += CODE_ALPHABET[byte % CODE_ALPHABET.length];
    if (code.length === CODE_LENGTH) break;
  }
  return code.length === CODE_LENGTH ? code : generateInviteCode();
}

/** Accepts "abcd-efgh-jkmn", spaces, lower case; returns the stored form or '' when malformed. */
export function normalizeInviteCode(raw) {
  const code = String(raw ?? '')
    .toUpperCase()
    .replace(/[\s-]/g, '');
  return code.length === CODE_LENGTH && [...code].every((c) => CODE_ALPHABET.includes(c)) ? code : '';
}

export const formatInviteCode = (code) => code.match(/.{1,4}/g).join('-');

const MAX_WRITE_ATTEMPTS = 12;

/**
 * Read-modify-write of a group with optimistic concurrency on `rev`. `mutate(group)` returns a $set
 * object, null to stop without writing, or throws. Returns the refreshed group.
 */
async function mutateGroup(filter, mutate) {
  for (let attempt = 0; attempt < MAX_WRITE_ATTEMPTS; attempt += 1) {
    const group = await StudyGroup.findOne(filter).lean();
    if (!group) throw groupNotFound();
    const set = await mutate(group);
    if (set === null) return group;
    const result = await StudyGroup.updateOne({ _id: group._id, rev: group.rev ?? 0 }, { $set: set, $inc: { rev: 1 } });
    if (result.matchedCount === 1) return StudyGroup.findById(group._id).lean();
    await new Promise((resolve) => setTimeout(resolve, 5 + Math.random() * 20 * (attempt + 1)));
  }
  throw new ApiError(503, 'The group is busy, please try again', 'SERVICE_UNAVAILABLE');
}

const inviteState = (invite, now = new Date()) => {
  if (!invite?.code) return null;
  return {
    code: formatInviteCode(invite.code),
    createdAt: invite.createdAt,
    expiresAt: invite.expiresAt ?? null,
    expired: Boolean(invite.expiresAt && new Date(invite.expiresAt) <= now),
  };
};

const sortMembers = (members) =>
  [...members].sort((a, b) => (a.role === 'owner' ? -1 : 0) - (b.role === 'owner' ? -1 : 0) || new Date(a.joinedAt) - new Date(b.joinedAt));

export async function serializeGroup(group, userId) {
  const names = await namesOf(group.members.map((m) => m.user));
  const me = memberOf(group, userId);
  const isOwner = sameId(group.owner, userId);
  const [setCount, openRooms] = await Promise.all([
    SharedSet.countDocuments({ group: group._id }),
    QuizRoom.countDocuments({
      group: group._id,
      status: mongoose.trusted({ $ne: 'finished' }),
      createdAt: mongoose.trusted({ $gte: new Date(Date.now() - ROOM_MAX_AGE_MS) }),
    }),
  ]);
  return {
    id: String(group._id),
    name: group.name,
    description: group.description ?? '',
    createdAt: group.createdAt,
    memberLimit: group.memberLimit ?? GROUP_MEMBER_LIMIT,
    memberCount: group.members.length,
    setCount,
    openRoomCount: openRooms,
    owner: { id: String(group.owner), name: names.get(String(group.owner)) ?? 'Former member' },
    me: { role: me?.role ?? 'member', isOwner, leaderboardOptIn: Boolean(me?.leaderboardOptIn), joinedAt: me?.joinedAt ?? null },
    members: sortMembers(group.members).map((m) => ({
      userId: String(m.user),
      name: names.get(String(m.user)) ?? 'Former member',
      role: m.role,
      joinedAt: m.joinedAt,
      isYou: sameId(m.user, userId),
    })),
    // The invite link is shown to the owner only.
    ...(isOwner ? { invite: inviteState(group.invite) } : {}),
  };
}

export async function listGroups(userId) {
  const groups = await StudyGroup.find({ 'members.user': userId }).sort({ updatedAt: -1 }).lean();
  const ids = groups.map((g) => g._id);
  const [setCounts, roomCounts, ownerNames] = await Promise.all([
    ids.length
      ? SharedSet.aggregate([{ $match: { group: mongoose.trusted({ $in: ids }) } }, { $group: { _id: '$group', count: { $sum: 1 } } }])
      : [],
    ids.length
      ? QuizRoom.aggregate([
          {
            $match: {
              group: mongoose.trusted({ $in: ids }),
              status: mongoose.trusted({ $ne: 'finished' }),
              createdAt: mongoose.trusted({ $gte: new Date(Date.now() - ROOM_MAX_AGE_MS) }),
            },
          },
          { $group: { _id: '$group', count: { $sum: 1 } } },
        ])
      : [],
    namesOf(groups.map((g) => g.owner)),
  ]);
  const setMap = new Map(setCounts.map((r) => [String(r._id), r.count]));
  const roomMap = new Map(roomCounts.map((r) => [String(r._id), r.count]));
  return groups.map((g) => ({
    id: String(g._id),
    name: g.name,
    description: g.description ?? '',
    role: memberOf(g, userId)?.role ?? 'member',
    memberCount: g.members.length,
    memberLimit: g.memberLimit ?? GROUP_MEMBER_LIMIT,
    setCount: setMap.get(String(g._id)) ?? 0,
    openRoomCount: roomMap.get(String(g._id)) ?? 0,
    ownerName: ownerNames.get(String(g.owner)) ?? 'Former member',
    createdAt: g.createdAt,
    updatedAt: g.updatedAt,
  }));
}

export async function createGroup(userId, { name, description }) {
  await nameOf(userId); // the account must still exist
  const owned = await StudyGroup.countDocuments({ owner: userId });
  if (owned >= MAX_OWNED_GROUPS) {
    throw ApiError.conflict(`You can own at most ${MAX_OWNED_GROUPS} groups`, 'GROUP_LIMIT_REACHED');
  }
  const memberships = await StudyGroup.countDocuments({ 'members.user': userId });
  if (memberships >= MAX_MEMBERSHIPS) {
    throw ApiError.conflict(`You can be in at most ${MAX_MEMBERSHIPS} groups`, 'GROUP_LIMIT_REACHED');
  }
  const now = new Date();
  const group = await StudyGroup.create({
    name,
    description: description ?? '',
    owner: userId,
    members: [{ user: userId, role: 'owner', joinedAt: now }],
    invite: { code: generateInviteCode(), createdAt: now, expiresAt: null },
  });
  return serializeGroup(group.toObject(), userId);
}

export async function getGroup(userId, groupId) {
  return serializeGroup(await loadGroupForMember(userId, groupId, { lean: true }), userId);
}

export async function updateGroup(userId, groupId, changes) {
  const group = await loadGroupForMember(userId, groupId, { lean: true });
  assertOwner(group, userId);
  await StudyGroup.updateOne({ _id: group._id }, { $set: changes }, { runValidators: true });
  return getGroup(userId, groupId);
}

/** Deletes a group with everything that lives only in it (sets, attempts, rooms, answers). */
export async function deleteGroupCascade(groupId) {
  const rooms = await QuizRoom.find({ group: groupId }, { _id: 1 }).lean();
  await Promise.all([
    rooms.length ? QuizAnswer.deleteMany({ room: mongoose.trusted({ $in: rooms.map((r) => r._id) }) }) : null,
    QuizRoom.deleteMany({ group: groupId }),
    SetAttempt.deleteMany({ group: groupId }),
    SharedSet.deleteMany({ group: groupId }),
  ]);
  await StudyGroup.deleteOne({ _id: groupId });
}

export async function deleteGroup(userId, groupId) {
  const group = await loadGroupForMember(userId, groupId, { lean: true });
  assertOwner(group, userId);
  await deleteGroupCascade(group._id);
}

export async function createInvite(userId, groupId, { expiresInDays }) {
  const group = await loadGroupForMember(userId, groupId, { lean: true });
  assertOwner(group, userId);
  const now = new Date();
  const invite = {
    code: generateInviteCode(),
    createdAt: now,
    expiresAt: expiresInDays ? new Date(now.getTime() + expiresInDays * 24 * 60 * 60 * 1000) : null,
  };
  await StudyGroup.updateOne({ _id: group._id }, { $set: { invite } });
  return inviteState(invite, now);
}

export async function revokeInvite(userId, groupId) {
  const group = await loadGroupForMember(userId, groupId, { lean: true });
  assertOwner(group, userId);
  await StudyGroup.updateOne({ _id: group._id }, { $set: { invite: null } });
}

const invalidInvite = () => new ApiError(404, 'This invite link is invalid or has expired', 'INVITE_INVALID');

/** Finds the group of a valid invite code; counts invalid codes against the user's attempt budget. */
async function findByInvite(userId, rawCode) {
  assertInviteAttemptsLeft(userId);
  const code = normalizeInviteCode(rawCode);
  const group = code ? await StudyGroup.findOne({ 'invite.code': code }).lean() : null;
  const expired = group?.invite?.expiresAt && new Date(group.invite.expiresAt) <= new Date();
  if (!group || expired) {
    recordInviteFailure(userId);
    throw invalidInvite();
  }
  return { group, code };
}

/** What the join page shows before joining (name, description, size, owner name — no members list). */
export async function previewInvite(userId, rawCode) {
  const { group } = await findByInvite(userId, rawCode);
  const alreadyMember = Boolean(memberOf(group, userId));
  return {
    group: {
      id: alreadyMember ? String(group._id) : undefined,
      name: group.name,
      description: group.description ?? '',
      memberCount: group.members.length,
      memberLimit: group.memberLimit ?? GROUP_MEMBER_LIMIT,
      ownerName: (await namesOf([group.owner])).get(String(group.owner)) ?? '',
      full: group.members.length >= (group.memberLimit ?? GROUP_MEMBER_LIMIT),
    },
    alreadyMember,
  };
}

export async function joinByInvite(userId, rawCode) {
  const { group: found, code } = await findByInvite(userId, rawCode);
  if (memberOf(found, userId)) return { group: await serializeGroup(found, userId), joined: false };
  await nameOf(userId);
  const memberships = await StudyGroup.countDocuments({ 'members.user': userId });
  if (memberships >= MAX_MEMBERSHIPS) {
    throw ApiError.conflict(`You can be in at most ${MAX_MEMBERSHIPS} groups`, 'GROUP_LIMIT_REACHED');
  }
  let joined = false;
  const group = await mutateGroup({ _id: found._id, 'invite.code': code }, (g) => {
    joined = false;
    if (memberOf(g, userId)) return null;
    if (g.members.length >= (g.memberLimit ?? GROUP_MEMBER_LIMIT)) {
      throw ApiError.conflict('This group is full', 'GROUP_FULL');
    }
    joined = true;
    return { members: [...g.members, { user: new mongoose.Types.ObjectId(String(userId)), role: 'member', joinedAt: new Date(), leaderboardOptIn: false }] };
  }).catch((err) => {
    // The invite was revoked/replaced between the lookup and the write.
    if (err?.statusCode === 404) throw invalidInvite();
    throw err;
  });
  return { group: await serializeGroup(group, userId), joined };
}

async function removeMember(groupId, memberId) {
  await mutateGroup({ _id: groupId }, (g) => {
    if (!memberOf(g, memberId)) return null;
    return { members: g.members.filter((m) => !sameId(m.user, memberId)) };
  });
  await QuizRoom.updateMany(
    { group: groupId, status: mongoose.trusted({ $ne: 'finished' }), 'participants.user': memberId },
    { $pull: { participants: { user: memberId } }, $inc: { version: 1 } },
  );
  // Their practice runs in this group are no longer reachable: remove them.
  await SetAttempt.deleteMany({ group: groupId, owner: memberId });
}

export async function leaveGroup(userId, groupId) {
  const group = await loadGroupForMember(userId, groupId, { lean: true });
  if (sameId(group.owner, userId)) {
    if (group.members.length > 1) {
      throw ApiError.conflict('Transfer the ownership to another member or delete the group before leaving', 'OWNER_CANNOT_LEAVE');
    }
    await deleteGroupCascade(group._id);
    return { deleted: true };
  }
  await removeMember(group._id, userId);
  return { deleted: false };
}

export async function kickMember(userId, groupId, memberId) {
  const group = await loadGroupForMember(userId, groupId, { lean: true });
  assertOwner(group, userId);
  if (sameId(memberId, userId)) throw ApiError.badRequest('You cannot remove yourself; leave or delete the group instead');
  if (!memberOf(group, memberId)) throw ApiError.notFound('Member not found');
  await removeMember(group._id, memberId);
  return getGroup(userId, groupId);
}

export async function transferOwnership(userId, groupId, newOwnerId) {
  const group = await loadGroupForMember(userId, groupId, { lean: true });
  assertOwner(group, userId);
  if (sameId(newOwnerId, userId)) throw ApiError.badRequest('You already own this group');
  await mutateGroup({ _id: group._id, owner: userId }, (g) => {
    if (!memberOf(g, newOwnerId)) throw ApiError.notFound('Member not found');
    return {
      owner: new mongoose.Types.ObjectId(String(newOwnerId)),
      members: g.members.map((m) => ({ ...m, role: sameId(m.user, newOwnerId) ? 'owner' : 'member' })),
    };
  });
  return getGroup(userId, groupId);
}

export async function updateMyMembership(userId, groupId, { leaderboardOptIn }) {
  await loadGroupForMember(userId, groupId, { lean: true });
  await mutateGroup({ _id: groupId, 'members.user': userId }, (g) => ({
    members: g.members.map((m) => (sameId(m.user, userId) ? { ...m, leaderboardOptIn } : m)),
  }));
  return getGroup(userId, groupId);
}

const round1 = (value) => Math.round(value * 10) / 10;

/**
 * Weekly group leaderboard (rolling last 7 days) of the members who opted in. Only counts and
 * averages are shown: practice answers (self-checks, mock-exam answers, shared-set answers),
 * average score of those answers (0–10) and flashcards reviewed — never what was practised.
 */
export async function getLeaderboard(userId, groupId, { now = new Date() } = {}) {
  const group = await loadGroupForMember(userId, groupId, { lean: true });
  const optedIn = group.members.filter((m) => m.leaderboardOptIn);
  const since = new Date(now.getTime() - LEADERBOARD_DAYS * 24 * 60 * 60 * 1000);
  const ids = optedIn.map((m) => m.user);
  const stats = new Map(ids.map((id) => [String(id), { practiced: 0, scoreSum: 0, scored: 0, cardsReviewed: 0 }]));
  const add = (owner, score) => {
    const entry = stats.get(String(owner));
    if (!entry) return;
    entry.practiced += 1;
    if (typeof score === 'number') {
      entry.scoreSum += score;
      entry.scored += 1;
    }
  };
  if (ids.length) {
    const inIds = mongoose.trusted({ $in: ids });
    const recent = mongoose.trusted({ $gte: since });
    const [attempts, mocks, setRuns, reviews] = await Promise.all([
      QuestionAttempt.find({ owner: inIds, createdAt: recent }, { owner: 1, score: 1 }).lean(),
      MockExam.find({ owner: inIds, updatedAt: recent }, { owner: 1, 'items.answeredAt': 1, 'items.score': 1 }).lean(),
      SetAttempt.find({ owner: inIds, updatedAt: recent }, { owner: 1, 'items.answeredAt': 1, 'items.score': 1 }).lean(),
      FlashcardReview.aggregate([
        { $match: { owner: inIds, reviewedAt: recent } },
        { $group: { _id: '$owner', count: { $sum: 1 } } },
      ]),
    ]);
    for (const a of attempts) add(a.owner, a.score);
    for (const run of [...mocks, ...setRuns]) {
      for (const item of run.items ?? []) {
        if (item.answeredAt && new Date(item.answeredAt) >= since && typeof item.score === 'number') add(run.owner, item.score);
      }
    }
    for (const r of reviews) {
      const entry = stats.get(String(r._id));
      if (entry) entry.cardsReviewed = r.count;
    }
  }
  const names = await namesOf(ids);
  const entries = optedIn
    .map((m) => {
      const s = stats.get(String(m.user));
      return {
        userId: String(m.user),
        name: names.get(String(m.user)) ?? 'Former member',
        isYou: sameId(m.user, userId),
        practiced: s.practiced,
        averageScore: s.scored ? round1(s.scoreSum / s.scored) : null,
        cardsReviewed: s.cardsReviewed,
      };
    })
    .sort((a, b) => b.practiced - a.practiced || (b.averageScore ?? -1) - (a.averageScore ?? -1) || b.cardsReviewed - a.cardsReviewed || a.name.localeCompare(b.name));
  let rank = 0;
  entries.forEach((entry, i) => {
    const prev = entries[i - 1];
    if (!prev || prev.practiced !== entry.practiced || prev.averageScore !== entry.averageScore || prev.cardsReviewed !== entry.cardsReviewed) rank = i + 1;
    entry.rank = rank;
  });
  return {
    days: LEADERBOARD_DAYS,
    since,
    optedIn: Boolean(memberOf(group, userId)?.leaderboardOptIn),
    optedInCount: entries.length,
    memberCount: group.members.length,
    entries,
  };
}

/**
 * Account deletion: owned groups go to the oldest remaining member (or are deleted when empty);
 * memberships, practice runs, quiz answers, hosted rooms and the sets the user shared are removed.
 */
export async function removeUserFromGroups(userId) {
  const groups = await StudyGroup.find({ 'members.user': userId }).lean();
  for (const group of groups) {
    const others = group.members.filter((m) => !sameId(m.user, userId));
    if (sameId(group.owner, userId)) {
      if (!others.length) {
        await deleteGroupCascade(group._id);
        continue;
      }
      const heir = [...others].sort((a, b) => new Date(a.joinedAt) - new Date(b.joinedAt))[0];
      await mutateGroup({ _id: group._id }, (g) => ({
        owner: heir.user,
        members: g.members.filter((m) => !sameId(m.user, userId)).map((m) => ({ ...m, role: sameId(m.user, heir.user) ? 'owner' : 'member' })),
      }));
    } else {
      await mutateGroup({ _id: group._id }, (g) => ({ members: g.members.filter((m) => !sameId(m.user, userId)) }));
    }
  }
  const hostedRooms = await QuizRoom.find({ host: userId }, { _id: 1 }).lean();
  const sharedSets = await SharedSet.find({ sharedBy: userId }, { _id: 1 }).lean();
  await Promise.all([
    hostedRooms.length ? QuizAnswer.deleteMany({ room: mongoose.trusted({ $in: hostedRooms.map((r) => r._id) }) }) : null,
    QuizRoom.deleteMany({ host: userId }),
    QuizAnswer.deleteMany({ user: userId }),
    SetAttempt.deleteMany({ owner: userId }),
    sharedSets.length ? SetAttempt.deleteMany({ set: mongoose.trusted({ $in: sharedSets.map((s) => s._id) }) }) : null,
    SharedSet.deleteMany({ sharedBy: userId }),
  ]);
  // Rooms the user only took part in: drop them from the participant lists.
  // (read-modify-write instead of $pull with a condition, for MongoDB-compatible servers such as FerretDB)
  const joinedRooms = await QuizRoom.find({ 'participants.user': userId }, { participants: 1 }).lean();
  for (const room of joinedRooms) {
    await QuizRoom.updateOne(
      { _id: room._id },
      { $set: { participants: room.participants.filter((p) => !sameId(p.user, userId)) }, $inc: { version: 1 } },
    );
  }
}
