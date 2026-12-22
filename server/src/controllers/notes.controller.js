import * as notes from '../services/notes.service.js';

const params = (req) => req.validated.params;

export const updateTopic = async (req, res) => {
  res.json({ topic: await notes.updateTopic(req.user.id, params(req).topicId, req.validated.body) });
};

export const reorderTopics = async (req, res) => {
  res.json({ topics: await notes.reorderTopics(req.user.id, params(req).subjectId, req.validated.body.topicIds) });
};

export const listTopicNotes = async (req, res) => {
  res.json({ notes: await notes.listTopicNotes(req.user.id, params(req).subjectId) });
};

export const saveTopicNote = async (req, res) => {
  res.json({ note: await notes.saveTopicNote(req.user.id, params(req).topicId, req.validated.body.body) });
};

export const addHighlight = async (req, res) => {
  const { note, highlight } = await notes.addHighlight(req.user.id, params(req).topicId, req.validated.body);
  res.status(201).json({ note, highlight });
};

export const updateHighlight = async (req, res) => {
  const { topicId, highlightId } = params(req);
  res.json({ note: await notes.updateHighlight(req.user.id, topicId, highlightId, req.validated.body) });
};

export const removeHighlight = async (req, res) => {
  const { topicId, highlightId } = params(req);
  res.json({ note: await notes.removeHighlight(req.user.id, topicId, highlightId) });
};

export const deleteTopicNote = async (req, res) => {
  await notes.deleteTopicNote(req.user.id, params(req).noteId);
  res.status(204).end();
};

export const exportMarkdown = async (req, res) => {
  const file = await notes.exportSubjectMarkdown(req.user.id, params(req).subjectId, req.validated.query);
  res.set({
    'Content-Type': 'text/markdown; charset=utf-8',
    'Content-Disposition': `attachment; filename="${file.filename}"; filename*=UTF-8''${encodeURIComponent(file.utf8Name)}`,
    'Cache-Control': 'no-store',
    'X-Topic-Count': String(file.topicCount),
  });
  res.send(file.body);
};
