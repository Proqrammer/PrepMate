import api from './api';

export async function getAdminOverview({ signal } = {}) {
  const { data } = await api.get('/admin/overview', { signal });
  return data;
}
export async function getAdminFailures({ signal } = {}) {
  const { data } = await api.get('/admin/failures', { signal });
  return data.failures;
}
export async function listAdminUsers(params, { signal } = {}) {
  const { data } = await api.get('/admin/users', { params, signal });
  return data;
}
export async function setUserDisabled(userId, disabled) {
  const { data } = await api.post(`/admin/users/${userId}/${disabled ? 'disable' : 'enable'}`);
  return data.user;
}
export async function getSystemInfo({ signal } = {}) {
  const { data } = await api.get('/admin/system', { signal });
  return data.system;
}
export async function getAuditLog(params, { signal } = {}) {
  const { data } = await api.get('/admin/audit-log', { params, signal });
  return data;
}
