import * as flashcards from '../services/flashcard.service.js';

const subjectIdOf = (req) => req.validated.params?.subjectId ?? null;

export const listCards = async (req, res) => {
  const { tzOffset, ...filters } = req.validated.query;
  res.json(await flashcards.listCards(req.user.id, subjectIdOf(req), filters, { tzOffset }));
};

export const getQueue = async (req, res) => {
  res.json(await flashcards.getQueue(req.user.id, subjectIdOf(req), req.validated.query));
};

export const getStats = async (req, res) => {
  res.json({ stats: await flashcards.getStats(req.user.id, subjectIdOf(req), req.validated.query) });
};

export const getOverview = async (req, res) => {
  res.json(await flashcards.getOverview(req.user.id, req.validated.query));
};

export const sync = async (req, res) => {
  const result = await flashcards.syncSubjectCards(req.user.id, subjectIdOf(req), {
    force: true,
    deck: await flashcards.prepareDeck(req.user.id, subjectIdOf(req)),
  });
  res.json({ sync: result });
};

export const createCard = async (req, res) => {
  res.status(201).json({ card: await flashcards.createCustomCard(req.user.id, subjectIdOf(req), req.validated.body) });
};

export const importCards = async (req, res) => {
  const { cards, topicId = null } = req.validated.body;
  const created = await flashcards.createCustomCardsBatch(
    req.user.id,
    subjectIdOf(req),
    cards.map((card) => ({ front: card.front, back: card.back, topicId })),
  );
  res.status(201).json({ cards: created, count: created.length });
};

export const updateCard = async (req, res) => {
  res.json({ card: await flashcards.updateCard(req.user.id, req.validated.params.cardId, req.validated.body) });
};

export const deleteCard = async (req, res) => {
  await flashcards.deleteCard(req.user.id, req.validated.params.cardId);
  res.status(204).end();
};

export const answer = async (req, res) => {
  res.json(await flashcards.answerFlashcard(req.user.id, req.validated.params.cardId, req.validated.body));
};

export const undo = async (req, res) => {
  res.json(await flashcards.undoAnswer(req.user.id, req.validated.params.cardId));
};

export const getSettings = async (req, res) => {
  res.json(await flashcards.getSettings(req.user.id, subjectIdOf(req)));
};

export const updateSettings = async (req, res) => {
  res.json(await flashcards.updateSettings(req.user.id, subjectIdOf(req), req.validated.body));
};

export const exportCards = async (req, res) => {
  const file = await flashcards.exportCards(req.user.id, subjectIdOf(req), { ...req.validated.query, language: req.interfaceLanguage });
  res.set({
    'Content-Type': file.contentType,
    'Content-Disposition': `attachment; filename="${file.filename}"`,
    'Cache-Control': 'no-store',
    'X-Card-Count': String(file.count),
  });
  res.send(file.body);
};
