import { z } from 'zod';
import { idParams, objectId } from './common.js';

const name = z.string().trim().min(2, 'Name must be at least 2 characters').max(80);
const description = z.string().trim().max(500);

export const createGroupSchema = {
  body: z.object({ name, description: description.optional() }).strict(),
};

export const groupParamsSchema = { params: idParams('groupId') };

export const updateGroupSchema = {
  params: idParams('groupId'),
  body: z
    .object({ name: name.optional(), description: description.optional() })
    .strict()
    .refine((body) => Object.keys(body).length > 0, { message: 'Nothing to update' }),
};

export const inviteSchema = {
  params: idParams('groupId'),
  body: z
    .object({ expiresInDays: z.number().int().min(1).max(30).nullable().optional() })
    .strict()
    .optional()
    .transform((body) => ({ expiresInDays: body?.expiresInDays ?? null })),
};

export const inviteCodeSchema = {
  params: z.object({ code: z.string().min(1).max(40) }),
};

export const memberParamsSchema = { params: idParams('groupId', 'userId') };

export const transferSchema = {
  params: idParams('groupId'),
  body: z.object({ userId: objectId }).strict(),
};

export const membershipSchema = {
  params: idParams('groupId'),
  body: z.object({ leaderboardOptIn: z.boolean() }).strict(),
};

const idList = z
  .array(objectId)
  .max(100)
  .transform((ids) => [...new Set(ids.map((id) => id.toLowerCase()))]);

export const shareSetSchema = {
  params: idParams('groupId'),
  body: z
    .object({
      subjectId: objectId,
      title: z.string().trim().min(2, 'Title must be at least 2 characters').max(120),
      description: description.optional(),
      questionIds: idList.optional().default([]),
      examQuestionIds: idList.optional().default([]),
      // The sharer confirms they are allowed to share what the model answers are derived from.
      confirmRights: z.literal(true, { error: 'Please confirm that you are allowed to share these questions' }),
    })
    .strict()
    .refine((body) => body.questionIds.length + body.examQuestionIds.length > 0, {
      message: 'Select at least one question to share',
      path: ['questionIds'],
    })
    .refine((body) => body.questionIds.length + body.examQuestionIds.length <= 100, {
      message: 'A shared set can hold at most 100 questions',
      path: ['questionIds'],
    }),
};

export const setParamsSchema = { params: idParams('setId') };

export const startAttemptSchema = {
  params: idParams('setId'),
  body: z
    .object({
      kinds: z.array(z.enum(['mcq', 'open', 'outline'])).max(3).optional(),
      questionCount: z.number().int().min(1).max(100).optional(),
      shuffle: z.boolean().optional(),
    })
    .strict()
    .optional()
    .transform((body) => ({ kinds: body?.kinds ?? [], questionCount: body?.questionCount ?? null, shuffle: body?.shuffle ?? false })),
};

export const attemptParamsSchema = { params: idParams('attemptId') };

export const attemptAnswerSchema = {
  params: idParams('attemptId'),
  body: z
    .object({
      index: z.number().int().min(0),
      selectedOptionIndex: z.number().int().min(0).optional(),
      answer: z.string().max(10000, 'Answer must be at most 10000 characters').optional(),
      selfAssessment: z.enum(['knew', 'partly', 'missed']).optional(),
    })
    .strict()
    .refine(
      (body) => [body.selectedOptionIndex, body.answer, body.selfAssessment].filter((v) => v !== undefined).length === 1,
      { message: 'Provide exactly one of selectedOptionIndex, answer or selfAssessment' },
    ),
};

export const copySetSchema = {
  params: idParams('setId'),
  body: z
    .object({
      subjectId: objectId,
      mode: z.enum(['questions', 'flashcards']).default('questions'),
      indexes: z.array(z.number().int().min(0)).max(100).optional(),
    })
    .strict(),
};

export const createRoomSchema = {
  params: idParams('groupId'),
  body: z
    .object({
      setId: objectId,
      timePerQuestionSec: z.number().int().min(5).max(120).optional(),
      questionCount: z.number().int().min(1).max(30).optional(),
    })
    .strict(),
};

export const roomParamsSchema = { params: idParams('roomId') };

export const roomStateSchema = {
  params: idParams('roomId'),
  query: z
    .object({ since: z.coerce.number().int().min(0).optional() })
    .optional()
    .transform((q) => ({ since: q?.since })),
};

export const roomAnswerSchema = {
  params: idParams('roomId'),
  body: z.object({ index: z.number().int().min(0), optionIndex: z.number().int().min(0) }).strict(),
};

export const roomNextSchema = {
  params: idParams('roomId'),
  body: z
    .object({
      from: z.object({ status: z.enum(['lobby', 'question', 'reveal', 'finished']), index: z.number().int().min(-1).optional() }).strict().optional(),
    })
    .strict()
    .optional()
    .transform((body) => ({ from: body?.from })),
};
