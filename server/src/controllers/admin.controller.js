import * as admin from '../services/admin/admin.service.js';

export const overview = async (_req, res) => {
  const [overviewData, series] = await Promise.all([admin.getOverview(), admin.getTimeSeries()]);
  res.json({ overview: overviewData, series });
};
export const failures = async (_req, res) => {
  res.json({ failures: await admin.getFailures() });
};
export const listUsers = async (req, res) => {
  res.json(await admin.listUsers(req.validated.query));
};
export const disableUser = async (req, res) => {
  res.json({ user: await admin.setUserDisabled(req.admin.id, req.validated.params.userId, true) });
};
export const enableUser = async (req, res) => {
  res.json({ user: await admin.setUserDisabled(req.admin.id, req.validated.params.userId, false) });
};
export const system = async (_req, res) => {
  res.json({ system: await admin.getSystemInfo() });
};
export const auditLog = async (req, res) => {
  res.json(await admin.getAuditLog(req.validated.query));
};
