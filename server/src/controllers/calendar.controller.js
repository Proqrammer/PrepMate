import * as calendar from '../services/calendar.service.js';

const sendIcs = (res, file) => {
  res.set({
    'Content-Type': 'text/calendar; charset=utf-8',
    'Content-Disposition': `attachment; filename="${file.filename}"; filename*=UTF-8''${encodeURIComponent(file.utf8Name)}`,
    'Cache-Control': 'no-store',
    'X-Event-Count': String(file.eventCount),
  });
  res.send(file.body);
};

export const downloadSubjectCalendar = async (req, res) => {
  sendIcs(res, await calendar.exportSubjectCalendar(req.user.id, req.validated.params.subjectId, req.validated.query));
};

export const downloadAllCalendar = async (req, res) => {
  sendIcs(res, await calendar.exportAllCalendar(req.user.id, req.validated.query));
};

export const listFeeds = async (req, res) => {
  res.json({ feeds: await calendar.listFeeds(req.user.id, req.validated.query) });
};

export const createFeed = async (req, res) => {
  res.status(201).json(await calendar.createFeed(req.user.id, req.validated.body));
};

export const revokeFeed = async (req, res) => {
  await calendar.revokeFeed(req.user.id, req.validated.params.feedId);
  res.status(204).end();
};

/** Public subscription feed (no login): read-only, private cache for 5 minutes, never indexed. */
export const feed = async (req, res) => {
  const body = await calendar.renderFeed(req.validated.params.token);
  res.set({
    'Content-Type': 'text/calendar; charset=utf-8',
    'Content-Disposition': 'inline; filename="prepmate.ics"',
    'Cache-Control': 'private, max-age=300',
    'X-Robots-Tag': 'noindex, nofollow',
  });
  res.send(body);
};
