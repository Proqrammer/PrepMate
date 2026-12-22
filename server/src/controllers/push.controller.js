import * as push from '../services/push.service.js';

export const key = async (_req, res) => {
  res.json({ publicKey: await push.getPublicKey() });
};

export const subscribe = async (req, res) => {
  await push.subscribe(req.user.id, req.validated.body);
  res.status(204).end();
};

export const unsubscribe = async (req, res) => {
  await push.unsubscribe(req.user.id, req.validated.body);
  res.status(204).end();
};

export const test = async (req, res) => {
  await push.sendTest(req.user.id, req.validated.body);
  res.status(204).end();
};
