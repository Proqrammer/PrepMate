import api from './api';

// ---- Groups -------------------------------------------------------------------------------------
export async function listGroups({ signal } = {}) {
  const { data } = await api.get('/groups', { signal });
  return data.groups;
}
export async function createGroup(payload) {
  const { data } = await api.post('/groups', payload);
  return data.group;
}
export async function getGroup(groupId, { signal } = {}) {
  const { data } = await api.get(`/groups/${groupId}`, { signal });
  return data.group;
}
export async function updateGroup(groupId, changes) {
  const { data } = await api.patch(`/groups/${groupId}`, changes);
  return data.group;
}
export async function deleteGroup(groupId) {
  await api.delete(`/groups/${groupId}`);
}
export async function createInvite(groupId, { expiresInDays = null } = {}) {
  const { data } = await api.post(`/groups/${groupId}/invite`, { expiresInDays });
  return data.invite;
}
export async function revokeInvite(groupId) {
  await api.delete(`/groups/${groupId}/invite`);
}
export async function previewInvite(code, { signal } = {}) {
  const { data } = await api.get(`/invites/${encodeURIComponent(code)}`, { signal });
  return data;
}
export async function joinGroup(code) {
  const { data } = await api.post(`/invites/${encodeURIComponent(code)}/join`);
  return data.group;
}
export async function leaveGroup(groupId) {
  const { data } = await api.post(`/groups/${groupId}/leave`);
  return data;
}
export async function removeMember(groupId, userId) {
  const { data } = await api.delete(`/groups/${groupId}/members/${userId}`);
  return data.group;
}
export async function transferOwnership(groupId, userId) {
  const { data } = await api.post(`/groups/${groupId}/transfer`, { userId });
  return data.group;
}
export async function setLeaderboardOptIn(groupId, leaderboardOptIn) {
  const { data } = await api.patch(`/groups/${groupId}/me`, { leaderboardOptIn });
  return data.group;
}
export async function getLeaderboard(groupId, { signal } = {}) {
  const { data } = await api.get(`/groups/${groupId}/leaderboard`, { signal });
  return data.leaderboard;
}

// ---- Shared question sets -----------------------------------------------------------------------
export async function listSets(groupId, { signal } = {}) {
  const { data } = await api.get(`/groups/${groupId}/sets`, { signal });
  return data.sets;
}
export async function shareSet(groupId, payload) {
  const { data } = await api.post(`/groups/${groupId}/sets`, payload);
  return data.set;
}
export async function getSet(setId, { signal } = {}) {
  const { data } = await api.get(`/shared-sets/${setId}`, { signal });
  return data.set;
}
export async function deleteSet(setId) {
  await api.delete(`/shared-sets/${setId}`);
}
export async function copySet(setId, payload) {
  const { data } = await api.post(`/shared-sets/${setId}/copy`, payload);
  return data.copied;
}
export async function listSetAttempts(setId, { signal } = {}) {
  const { data } = await api.get(`/shared-sets/${setId}/attempts`, { signal });
  return data.attempts;
}
export async function startSetAttempt(setId, options = {}) {
  const { data } = await api.post(`/shared-sets/${setId}/attempts`, options);
  return data.attempt;
}
export async function getSetAttempt(attemptId, { signal } = {}) {
  const { data } = await api.get(`/set-attempts/${attemptId}`, { signal });
  return data.attempt;
}
export async function answerSetAttempt(attemptId, body) {
  const { data } = await api.post(`/set-attempts/${attemptId}/answers`, body);
  return data.attempt;
}
export async function finishSetAttempt(attemptId) {
  const { data } = await api.post(`/set-attempts/${attemptId}/finish`);
  return data.attempt;
}

// ---- Quiz rooms (never cached offline: live state) ----------------------------------------------
export async function listRooms(groupId, { signal } = {}) {
  const { data } = await api.get(`/groups/${groupId}/rooms`, { signal });
  return data;
}
export async function createRoom(groupId, payload) {
  const { data } = await api.post(`/groups/${groupId}/rooms`, payload);
  return data.room;
}
/** `since`: the version the client has; the server answers `{ unchanged: true }` when nothing changed. */
export async function getRoomState(roomId, { since, signal } = {}) {
  const { data } = await api.get(`/rooms/${roomId}`, { params: since === undefined ? {} : { since }, signal });
  return data.room;
}
const roomAction = (action) => async (roomId, body) => {
  const { data } = await api.post(`/rooms/${roomId}/${action}`, body ?? {});
  return data.room;
};
export const joinRoom = roomAction('join');
export const startRoom = roomAction('start');
export const answerRoom = roomAction('answer');
export const nextRoomStep = roomAction('next');
export const closeRoom = roomAction('close');
