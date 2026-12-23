/**
 * Quiz rooms (W3 #13): a live-ish group quiz over the multiple-choice questions of a shared set.
 *
 * - The server owns the clock: a question runs from questionStartedAt to questionEndsAt; answers are
 *   accepted until questionEndsAt + ANSWER_GRACE_MS (network latency) and scored from server time.
 * - Clients poll GET /rooms/:id?since=<version> about every 2 s. Every state change increments
 *   `version`; when nothing changed the answer is a tiny `{ unchanged: true }`.
 * - Timed transitions happen lazily on the next request: question → reveal when the time is up (or
 *   right after the last participant answered), reveal → next question after REVEAL_AUTO_ADVANCE_MS if
 *   the host has not pressed "Next" (a disconnected host cannot block the room).
 * - Answers are separate QuizAnswer documents (unique per room/user/question), so 50 people answering
 *   at once never fight over one document; room transitions use optimistic concurrency on `version`.
 */
import mongoose from 'mongoose';
import { QuizAnswer, QuizRoom } from '../../models/index.js';
import { ApiError } from '../../utils/ApiError.js';
import { assertMember, loadGroupForMember, nameOf, namesOf, sameId } from './access.js';
import { loadSetForMember } from './sharedSet.service.js';

export const ANSWER_GRACE_MS = 1500;
export const REVEAL_AUTO_ADVANCE_MS = 30_000;
export const ROOM_MAX_AGE_MS = 6 * 60 * 60 * 1000;
export const MAX_ROOM_PARTICIPANTS = 50;
export const MAX_OPEN_ROOMS_PER_GROUP = 3;
export const MAX_ROOM_QUESTIONS = 30;
const BASE_POINTS = 500;
const SPEED_POINTS = 500;

const roomNotFound = () => ApiError.notFound('Quiz room not found');
const notHost = () => new ApiError(403, 'Only the host can do this', 'NOT_ROOM_HOST');

/** 500 points for a correct answer plus up to 500 for speed; 0 for a wrong one. */
export function pointsFor({ correct, elapsedMs, limitMs }) {
  if (!correct) return 0;
  const ratio = Math.min(1, Math.max(0, elapsedMs / limitMs));
  return BASE_POINTS + Math.round(SPEED_POINTS * (1 - ratio));
}

const shuffle = (list) => {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
};

export async function createRoom(userId, groupId, { setId, timePerQuestionSec, questionCount }) {
  await loadGroupForMember(userId, groupId, { lean: true });
  const set = await loadSetForMember(userId, setId);
  if (!sameId(set.group, groupId)) throw ApiError.notFound('Question set not found');
  const mcqs = set.items.filter((item) => item.kind === 'mcq' && item.options.length >= 2 && item.correctOptionIndex !== null);
  if (!mcqs.length) {
    throw ApiError.conflict('A quiz room needs multiple-choice questions; this set has none', 'NO_MCQ_QUESTIONS');
  }
  const open = await QuizRoom.countDocuments({ group: groupId, status: mongoose.trusted({ $ne: 'finished' }), createdAt: mongoose.trusted({ $gte: new Date(Date.now() - ROOM_MAX_AGE_MS) }) });
  if (open >= MAX_OPEN_ROOMS_PER_GROUP) {
    throw ApiError.conflict(`At most ${MAX_OPEN_ROOMS_PER_GROUP} quiz rooms can be open in a group at a time`, 'ROOM_LIMIT_REACHED');
  }
  const count = Math.min(questionCount ?? 10, mcqs.length, MAX_ROOM_QUESTIONS);
  const hostName = await nameOf(userId);
  const room = await QuizRoom.create({
    group: groupId,
    set: set._id,
    setTitle: set.title,
    host: userId,
    hostName,
    timePerQuestionSec: timePerQuestionSec ?? 20,
    questions: shuffle(mcqs)
      .slice(0, count)
      .map((item) => ({
        topicTitle: item.topicTitle,
        prompt: item.prompt,
        options: item.options,
        correctOptionIndex: item.correctOptionIndex,
        explanation: item.explanation,
      })),
    participants: [{ user: userId, name: hostName, joinedAt: new Date() }],
  });
  return getRoomState(userId, room._id, {});
}

async function loadRoomForMember(userId, roomId) {
  const room = await QuizRoom.findById(roomId).lean();
  if (!room) throw roomNotFound();
  try {
    await assertMember(userId, room.group);
  } catch {
    throw roomNotFound();
  }
  return room;
}

/** Conditional write on `version`; returns the new room or null when someone else changed it first. */
async function writeRoom(room, set) {
  return QuizRoom.findOneAndUpdate({ _id: room._id, version: room.version }, { $set: set, $inc: { version: 1 } }, { returnDocument: 'after' }).lean();
}

const startQuestion = (room, index, now) => ({
  status: 'question',
  currentIndex: index,
  questionStartedAt: now,
  questionEndsAt: new Date(now.getTime() + room.timePerQuestionSec * 1000),
  revealedAt: null,
  ...(index === 0 ? { startedAt: now } : {}),
});

const nextStep = (room, now) =>
  room.currentIndex + 1 < room.questions.length
    ? startQuestion(room, room.currentIndex + 1, now)
    : { status: 'finished', finishedAt: now, revealedAt: room.revealedAt };

/** The transition due at `now` for a room, or null. */
function dueTransition(room, now) {
  if (room.status === 'finished') return null;
  if (now - new Date(room.createdAt) > ROOM_MAX_AGE_MS) return { status: 'finished', finishedAt: now };
  if (room.status === 'question' && now > new Date(room.questionEndsAt).getTime() + ANSWER_GRACE_MS) {
    return { status: 'reveal', revealedAt: now };
  }
  if (room.status === 'reveal' && now - new Date(room.revealedAt) > REVEAL_AUTO_ADVANCE_MS) return nextStep(room, now);
  return null;
}

/** Applies due timed transitions (lazily, on any request). */
async function settle(room) {
  let current = room;
  for (let i = 0; i < 10; i += 1) {
    const now = new Date();
    const set = dueTransition(current, now);
    if (!set) return current;
    const written = await writeRoom(current, set);
    current = written ?? (await QuizRoom.findById(room._id).lean());
    if (!current) throw roomNotFound();
  }
  return current;
}

// Public (not personal) part of the state per room and version: many members poll the same version.
const stateCache = new Map();
const STATE_CACHE_SIZE = 200;

async function publicState(room) {
  const cached = stateCache.get(String(room._id));
  if (cached && cached.version === room.version) return cached;
  const answers = await QuizAnswer.find({ room: room._id }, { user: 1, index: 1, optionIndex: 1, correct: 1, points: 1 }).lean();
  const names = await namesOf([room.host]);
  const byUser = new Map();
  for (const a of answers) {
    const key = String(a.user);
    if (!byUser.has(key)) byUser.set(key, new Map());
    byUser.get(key).set(a.index, a);
  }
  const showingQuestion = room.status === 'question' || room.status === 'reveal';
  const reveal = room.status === 'reveal' || room.status === 'finished';
  const current = showingQuestion ? room.questions[room.currentIndex] : null;
  const currentAnswers = answers.filter((a) => a.index === room.currentIndex);
  const distribution = current && room.status === 'reveal' ? current.options.map((_, i) => currentAnswers.filter((a) => a.optionIndex === i).length) : null;

  const scoreboard = room.participants
    .map((p) => {
      const mine = byUser.get(String(p.user)) ?? new Map();
      let score = 0;
      let correct = 0;
      for (const [index, a] of mine) {
        // Points of the running question count only once it is revealed.
        if (room.status === 'question' && index === room.currentIndex) continue;
        score += a.points;
        if (a.correct) correct += 1;
      }
      const last = mine.get(room.currentIndex);
      return {
        userId: String(p.user),
        name: p.name,
        score,
        correct,
        answeredCurrent: Boolean(last),
        lastPoints: reveal && last ? last.points : null,
        lastCorrect: reveal && last ? last.correct : null,
      };
    })
    .sort((a, b) => b.score - a.score || b.correct - a.correct || a.name.localeCompare(b.name));
  scoreboard.forEach((row, i) => {
    const prev = scoreboard[i - 1];
    row.rank = prev && prev.score === row.score && prev.correct === row.correct ? prev.rank : i + 1;
  });

  const state = {
    id: String(room._id),
    groupId: String(room.group),
    setId: room.set ? String(room.set) : null,
    setTitle: room.setTitle,
    host: { id: String(room.host), name: names.get(String(room.host)) ?? room.hostName },
    status: room.status,
    version: room.version,
    questionCount: room.questions.length,
    currentIndex: room.currentIndex,
    timePerQuestionSec: room.timePerQuestionSec,
    question: current
      ? {
          index: room.currentIndex,
          topicTitle: current.topicTitle,
          prompt: current.prompt,
          options: current.options,
          startedAt: room.questionStartedAt,
          endsAt: room.questionEndsAt,
          // The correct option is only sent once the question is closed.
          ...(room.status === 'reveal' ? { correctOptionIndex: current.correctOptionIndex, explanation: current.explanation, distribution } : {}),
        }
      : null,
    autoAdvanceAt: room.status === 'reveal' ? new Date(new Date(room.revealedAt).getTime() + REVEAL_AUTO_ADVANCE_MS) : null,
    answeredCount: showingQuestion ? currentAnswers.length : 0,
    participantCount: room.participants.length,
    maxParticipants: MAX_ROOM_PARTICIPANTS,
    scoreboard,
    createdAt: room.createdAt,
    startedAt: room.startedAt,
    finishedAt: room.finishedAt,
  };
  const entry = { version: room.version, state, byUser };
  stateCache.delete(String(room._id));
  stateCache.set(String(room._id), entry);
  if (stateCache.size > STATE_CACHE_SIZE) stateCache.delete(stateCache.keys().next().value);
  return entry;
}

export async function getRoomState(userId, roomId, { since } = {}) {
  const room = await settle(await loadRoomForMember(userId, roomId));
  const serverNow = new Date();
  if (since !== undefined && since === room.version) {
    return { unchanged: true, version: room.version, status: room.status, serverNow };
  }
  const { state, byUser } = await publicState(room);
  const mine = byUser.get(String(userId));
  const myAnswer = mine?.get(room.currentIndex);
  const revealMine = room.status !== 'question';
  return {
    ...state,
    serverNow,
    you: {
      userId: String(userId),
      joined: room.participants.some((p) => sameId(p.user, userId)),
      isHost: sameId(room.host, userId),
      answer: myAnswer
        ? {
            index: myAnswer.index,
            optionIndex: myAnswer.optionIndex,
            ...(revealMine ? { correct: myAnswer.correct, points: myAnswer.points } : {}),
          }
        : null,
    },
  };
}

export async function listRooms(userId, groupId) {
  await loadGroupForMember(userId, groupId, { lean: true });
  const rooms = await QuizRoom.find({ group: groupId }, { questions: 0 }).sort({ createdAt: -1 }).limit(30).lean();
  const now = Date.now();
  const list = rooms.map((room) => {
    const stale = room.status !== 'finished' && now - new Date(room.createdAt) > ROOM_MAX_AGE_MS;
    return {
      id: String(room._id),
      setTitle: room.setTitle,
      hostName: room.hostName,
      isHost: sameId(room.host, userId),
      status: stale ? 'finished' : room.status,
      participantCount: room.participants.length,
      joined: room.participants.some((p) => sameId(p.user, userId)),
      timePerQuestionSec: room.timePerQuestionSec,
      currentIndex: room.currentIndex,
      createdAt: room.createdAt,
      finishedAt: room.finishedAt,
    };
  });
  const open = list.filter((r) => r.status !== 'finished');
  const recent = list.filter((r) => r.status === 'finished').slice(0, 5);
  return { open, recent };
}

async function mutateRoom(userId, roomId, decide) {
  for (let i = 0; i < 20; i += 1) {
    const room = await settle(await loadRoomForMember(userId, roomId));
    const set = await decide(room, new Date());
    if (set === null) return room;
    if (await writeRoom(room, set)) return null;
    await new Promise((resolve) => setTimeout(resolve, 5 + Math.random() * 15));
  }
  throw new ApiError(503, 'The room is busy, please try again', 'SERVICE_UNAVAILABLE');
}

export async function joinRoom(userId, roomId) {
  await mutateRoom(userId, roomId, async (room) => {
    if (room.participants.some((p) => sameId(p.user, userId))) return null;
    if (room.status === 'finished') throw ApiError.conflict('This quiz has already finished', 'ROOM_FINISHED');
    if (room.participants.length >= MAX_ROOM_PARTICIPANTS) throw ApiError.conflict('This quiz room is full', 'ROOM_FULL');
    const name = await nameOf(userId);
    return { participants: [...room.participants, { user: new mongoose.Types.ObjectId(String(userId)), name, joinedAt: new Date() }] };
  });
  return getRoomState(userId, roomId);
}

export async function startRoom(userId, roomId) {
  await mutateRoom(userId, roomId, (room, now) => {
    if (!sameId(room.host, userId)) throw notHost();
    if (room.status !== 'lobby') throw ApiError.conflict('The quiz has already started', 'ROOM_STARTED');
    return startQuestion(room, 0, now);
  });
  return getRoomState(userId, roomId);
}

/** Host: closes the running question early, or moves on from the scoreboard. */
export async function nextStepRoom(userId, roomId, { from }) {
  await mutateRoom(userId, roomId, (room, now) => {
    if (!sameId(room.host, userId)) throw notHost();
    // `from` = the status the host saw; a stale click (the room already moved on) does nothing.
    if (from && from.status !== room.status) return null;
    if (from && from.index !== undefined && from.index !== room.currentIndex) return null;
    if (room.status === 'question') return { status: 'reveal', revealedAt: now };
    if (room.status === 'reveal') return nextStep(room, now);
    if (room.status === 'lobby') throw ApiError.conflict('Start the quiz first', 'ROOM_NOT_STARTED');
    return null;
  });
  return getRoomState(userId, roomId);
}

export async function closeRoom(userId, roomId) {
  await mutateRoom(userId, roomId, (room, now) => {
    if (!sameId(room.host, userId)) throw notHost();
    if (room.status === 'finished') return null;
    return { status: 'finished', finishedAt: now, ...(room.status === 'question' ? { revealedAt: now } : {}) };
  });
  return getRoomState(userId, roomId);
}

export async function answerRoom(userId, roomId, { index, optionIndex }) {
  const room = await settle(await loadRoomForMember(userId, roomId));
  const now = new Date();
  if (!room.participants.some((p) => sameId(p.user, userId))) throw ApiError.conflict('Join the quiz first', 'NOT_JOINED');
  if (room.status !== 'question' || room.currentIndex !== index) {
    throw ApiError.conflict('This question is closed', 'QUESTION_CLOSED');
  }
  if (now.getTime() > new Date(room.questionEndsAt).getTime() + ANSWER_GRACE_MS) {
    throw ApiError.conflict('Time is up for this question', 'QUESTION_CLOSED');
  }
  const question = room.questions[index];
  if (optionIndex >= question.options.length) {
    throw ApiError.badRequest(`optionIndex must be between 0 and ${question.options.length - 1}`);
  }
  const correct = optionIndex === question.correctOptionIndex;
  const elapsedMs = Math.max(0, now - new Date(room.questionStartedAt));
  try {
    await QuizAnswer.create({
      room: room._id,
      user: userId,
      index,
      optionIndex,
      correct,
      points: pointsFor({ correct, elapsedMs, limitMs: room.timePerQuestionSec * 1000 }),
      elapsedMs,
      answeredAt: now,
    });
  } catch (err) {
    if (err?.code === 11000) throw ApiError.conflict('You have already answered this question', 'ALREADY_ANSWERED');
    throw err;
  }
  const bumped = await QuizRoom.findOneAndUpdate(
    { _id: room._id, status: 'question', currentIndex: index },
    { $inc: { version: 1 } },
    { returnDocument: 'after' },
  ).lean();
  if (!bumped) {
    await QuizAnswer.deleteOne({ room: room._id, user: userId, index });
    throw ApiError.conflict('This question is closed', 'QUESTION_CLOSED');
  }
  // Everyone answered → show the result right away.
  const answered = await QuizAnswer.countDocuments({ room: room._id, index });
  if (answered >= room.participants.length) {
    await mutateRoom(userId, roomId, (latest, at) =>
      latest.status === 'question' && latest.currentIndex === index ? { status: 'reveal', revealedAt: at } : null,
    ).catch(() => {});
  }
  return getRoomState(userId, roomId);
}
