import { search } from '../services/search.service.js';

export const searchContent = async (req, res) => {
  res.json(await search(req.user.id, req.validated.query));
};
