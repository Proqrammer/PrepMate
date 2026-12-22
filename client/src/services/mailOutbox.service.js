import api from './api';

/** R3-B: admin dev outbox (emails stored instead of sent when SMTP is not configured). */
export async function getOutbox(params, { signal } = {}) {
  const { data } = await api.get('/admin/outbox', { params, signal });
  return data;
}

export async function clearOutbox() {
  await api.delete('/admin/outbox');
}
