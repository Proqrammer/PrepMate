import { env } from '../config/env.js';
import { createBackup, listBackups, restoreBackup } from '../services/backup.service.js';

/** Backups of all data (administrators only). */
export const list = async (_req, res) => {
  res.json({ folder: env.BACKUP_DIR, automatic: env.BACKUP_ENABLED, backups: await listBackups() });
};

export const create = async (_req, res) => {
  res.status(201).json({ backup: await createBackup() });
};

export const restore = async (req, res) => {
  res.json(await restoreBackup(req.validated.params.name));
};
