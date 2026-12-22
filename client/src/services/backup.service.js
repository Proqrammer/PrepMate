import api from './api';

/** Backups of all data (administrators only): { folder, automatic, backups: [{ name, size, createdAt }] }. */
export async function getBackups({ signal } = {}) {
  const { data } = await api.get('/admin/backups', { signal });
  return data;
}
export const createBackup = () => api.post('/admin/backups', {}, { timeout: 5 * 60_000 });
export const restoreBackup = (name) => api.post(`/admin/backups/${encodeURIComponent(name)}/restore`, {}, { timeout: 10 * 60_000 });
