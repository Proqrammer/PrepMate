import * as share from '../services/share.service.js';

export const getShare = async (req, res) => {
  res.json(await share.getShare(req.user.id, req.validated.params.subjectId));
};

export const createShare = async (req, res) => {
  res.json(await share.createShare(req.user.id, req.validated.params.subjectId));
};

export const stopShare = async (req, res) => {
  await share.stopShare(req.user.id, req.validated.params.subjectId);
  res.status(204).end();
};

/** Public (no login). */
export const readList = async (req, res) => {
  res.json(await share.readSharedList(req.validated.params.token));
};

export const importList = async (req, res) => {
  res.status(201).json(await share.importSharedList(req.user.id, req.validated.params.token, req.validated.body));
};
