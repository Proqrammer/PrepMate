import { getCheatSheet } from '../services/cheatsheet.service.js';
import { getConceptMap } from '../services/conceptMap.service.js';

export const cheatSheet = async (req, res) => {
  res.json({ cheatSheet: await getCheatSheet(req.user.id, req.validated.params.subjectId) });
};

export const conceptMap = async (req, res) => {
  res.json({ conceptMap: await getConceptMap(req.user.id, req.validated.params.subjectId) });
};
