import { askSubject } from '../services/chat.service.js';

export const ask = async (req, res) => {
  res.json({ reply: await askSubject(req.user.id, req.validated.params.subjectId, req.validated.body) });
};
