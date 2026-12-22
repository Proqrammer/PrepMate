import api from './api';

/** R3-B: password reset, email verification, email change, terms acceptance. */
export async function requestPasswordReset(email) {
  const { data } = await api.post('/auth/forgot-password', { email });
  return data;
}

export async function checkResetToken(token) {
  const { data } = await api.post('/auth/reset-password/check', { token });
  return data.valid;
}

export async function resetPassword({ token, password }) {
  await api.post('/auth/reset-password', { token, password });
}

export async function verifyEmail(token) {
  const { data } = await api.post('/auth/verify-email', { token });
  return data; // { verified, emailChanged, email }
}

export async function resendVerification() {
  const { data } = await api.post('/auth/verify-email/resend');
  return data.sentTo;
}

export async function requestEmailChange({ newEmail, password }) {
  const { data } = await api.post('/auth/me/email', { newEmail, password });
  return data.user;
}

export async function cancelEmailChange() {
  const { data } = await api.delete('/auth/me/email');
  return data.user;
}

export async function acceptTerms() {
  const { data } = await api.post('/auth/me/terms', { accept: true });
  return data.user;
}
