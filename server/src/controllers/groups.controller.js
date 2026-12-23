import * as copies from '../services/groups/copy.service.js';
import * as groups from '../services/groups/group.service.js';
import * as rooms from '../services/groups/quizRoom.service.js';
import * as sets from '../services/groups/sharedSet.service.js';

const uid = (req) => req.user.id;

export const listGroups = async (req, res) => {
  res.json({ groups: await groups.listGroups(uid(req)) });
};
export const createGroup = async (req, res) => {
  res.status(201).json({ group: await groups.createGroup(uid(req), req.validated.body) });
};
export const getGroup = async (req, res) => {
  res.json({ group: await groups.getGroup(uid(req), req.validated.params.groupId) });
};
export const updateGroup = async (req, res) => {
  res.json({ group: await groups.updateGroup(uid(req), req.validated.params.groupId, req.validated.body) });
};
export const deleteGroup = async (req, res) => {
  await groups.deleteGroup(uid(req), req.validated.params.groupId);
  res.status(204).end();
};
export const createInvite = async (req, res) => {
  res.status(201).json({ invite: await groups.createInvite(uid(req), req.validated.params.groupId, req.validated.body) });
};
export const revokeInvite = async (req, res) => {
  await groups.revokeInvite(uid(req), req.validated.params.groupId);
  res.status(204).end();
};
export const previewInvite = async (req, res) => {
  res.json(await groups.previewInvite(uid(req), req.validated.params.code));
};
export const joinByInvite = async (req, res) => {
  const { group, joined } = await groups.joinByInvite(uid(req), req.validated.params.code);
  res.status(joined ? 201 : 200).json({ group, joined });
};
export const leaveGroup = async (req, res) => {
  res.json(await groups.leaveGroup(uid(req), req.validated.params.groupId));
};
export const removeMember = async (req, res) => {
  const { groupId, userId } = req.validated.params;
  res.json({ group: await groups.kickMember(uid(req), groupId, userId) });
};
export const transferOwnership = async (req, res) => {
  res.json({ group: await groups.transferOwnership(uid(req), req.validated.params.groupId, req.validated.body.userId) });
};
export const updateMembership = async (req, res) => {
  res.json({ group: await groups.updateMyMembership(uid(req), req.validated.params.groupId, req.validated.body) });
};
export const leaderboard = async (req, res) => {
  res.json({ leaderboard: await groups.getLeaderboard(uid(req), req.validated.params.groupId) });
};

export const listSets = async (req, res) => {
  res.json({ sets: await sets.listSets(uid(req), req.validated.params.groupId) });
};
export const shareSet = async (req, res) => {
  res.status(201).json({ set: await sets.shareSet(uid(req), req.validated.params.groupId, req.validated.body) });
};
export const getSet = async (req, res) => {
  res.json({ set: await sets.getSet(uid(req), req.validated.params.setId) });
};
export const deleteSet = async (req, res) => {
  await sets.deleteSet(uid(req), req.validated.params.setId);
  res.status(204).end();
};
export const copySet = async (req, res) => {
  res.json({ copied: await copies.copySetToSubject(uid(req), req.validated.params.setId, req.validated.body) });
};
export const startAttempt = async (req, res) => {
  res.status(201).json({ attempt: await sets.startAttempt(uid(req), req.validated.params.setId, req.validated.body) });
};
export const listAttempts = async (req, res) => {
  res.json({ attempts: await sets.listMyAttempts(uid(req), req.validated.params.setId) });
};
export const getAttempt = async (req, res) => {
  res.json({ attempt: sets.serializeAttempt(await sets.getAttempt(uid(req), req.validated.params.attemptId)) });
};
export const answerAttempt = async (req, res) => {
  res.json({ attempt: await sets.answerAttemptItem(uid(req), req.validated.params.attemptId, { ...req.validated.body, language: req.interfaceLanguage }) });
};
export const finishAttempt = async (req, res) => {
  res.json({ attempt: await sets.finishAttempt(uid(req), req.validated.params.attemptId) });
};

export const listRooms = async (req, res) => {
  res.json(await rooms.listRooms(uid(req), req.validated.params.groupId));
};
export const createRoom = async (req, res) => {
  res.status(201).json({ room: await rooms.createRoom(uid(req), req.validated.params.groupId, req.validated.body) });
};
export const roomState = async (req, res) => {
  // Live state: never cached by the browser, a proxy or the service worker.
  res.set('Cache-Control', 'no-store');
  res.json({ room: await rooms.getRoomState(uid(req), req.validated.params.roomId, req.validated.query) });
};
export const joinRoom = async (req, res) => {
  res.json({ room: await rooms.joinRoom(uid(req), req.validated.params.roomId) });
};
export const startRoom = async (req, res) => {
  res.json({ room: await rooms.startRoom(uid(req), req.validated.params.roomId) });
};
export const answerRoom = async (req, res) => {
  res.json({ room: await rooms.answerRoom(uid(req), req.validated.params.roomId, req.validated.body) });
};
export const nextRoom = async (req, res) => {
  res.json({ room: await rooms.nextStepRoom(uid(req), req.validated.params.roomId, req.validated.body) });
};
export const closeRoom = async (req, res) => {
  res.json({ room: await rooms.closeRoom(uid(req), req.validated.params.roomId) });
};
