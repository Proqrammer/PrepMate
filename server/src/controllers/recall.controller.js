import { removeUploadedFiles } from '../middlewares/upload.js';
import { answerTools, textOfPhoto, textOfRecording } from '../services/recall/answerInput.js';
import * as service from '../services/recall.service.js';
import { countEvents } from '../services/usageEvents.service.js';
import { ApiError } from '../utils/ApiError.js';

export const today = async (req, res) => {
  res.json(await service.getToday(req.user.id, req.validated.query));
};

export const courses = async (req, res) => {
  res.json({ courses: await service.listCourses(req.user.id, req.validated.query) });
};

export const course = async (req, res) => {
  res.json(await service.getCourse(req.user.id, req.validated.params.subjectId, req.validated.query));
};

export const question = async (req, res) => {
  res.json(await service.getQuestion(req.user.id, req.validated.params.questionId, req.validated.query));
};

export const answer = async (req, res) => {
  res.json(await service.saveAttempt(req.user.id, req.validated.params.questionId, req.validated.body));
};

export const plan = async (req, res) => {
  res.json({ plan: await service.savePlan(req.user.id, req.validated.body) });
};

export const suggestions = async (req, res) => {
  res.json({ suggestions: await service.getSuggestions(req.user.id, req.validated.params.subjectId) });
};

export const addQuestions = async (req, res) => {
  res.status(201).json({ questions: await service.addQuestions(req.user.id, req.validated.params.subjectId, req.validated.body) });
};

export const lastDay = async (req, res) => {
  res.json(await service.getLastDay(req.user.id, req.validated.params.subjectId, req.validated.query));
};

export const tools = async (_req, res) => {
  res.json(await answerTools());
};

/** The text of an uploaded file. The work stops when the student leaves the page; the file is always deleted. */
const textFrom = (read) => async (req, res) => {
  if (!req.file) throw ApiError.badRequest('Send one file in the "file" field');
  const gone = new AbortController();
  res.on('close', () => gone.abort(new Error('The request was cancelled')));
  try {
    const text = await read(req.file.path, { signal: gone.signal });
    res.json({ text });
  } catch (err) {
    if (!gone.signal.aborted) throw err;
  } finally {
    await removeUploadedFiles([req.file]);
  }
};
export const speechText = textFrom(textOfRecording);
export const photoText = textFrom(textOfPhoto);

export const usageEvents = async (_req, res) => {
  res.json({ events: await countEvents() });
};
