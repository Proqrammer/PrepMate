import api from './api';

/** Notifications while PrepMate is closed: the browsers of the student. */

export async function getPushKey() {
  const { data } = await api.get('/push/key');
  return data.publicKey;
}

/** `subscription`: PushSubscription of the browser. */
export const savePushSubscription = (subscription) => {
  const { endpoint, keys } = subscription.toJSON();
  return api.put('/push/subscription', { endpoint, keys, tz: Intl.DateTimeFormat().resolvedOptions().timeZone });
};

export const deletePushSubscription = (endpoint) => api.delete('/push/subscription', { data: { endpoint } });

/** A browser that has just been switched on is not known to its push service at once: the server tries for a while. */
export const sendTestPush = (endpoint) => api.post('/push/test', { endpoint }, { timeout: 60_000 });
