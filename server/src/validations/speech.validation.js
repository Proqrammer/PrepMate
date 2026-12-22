import { z } from 'zod';

/** Read-aloud with the natural voices: one sentence at a time. */
export const speakSchema = {
  body: z
    .object({
      text: z.string().trim().min(1).max(600),
      voiceId: z.string().min(1).max(40),
    })
    .strict(),
};

export const warmSchema = {
  body: z.object({ voiceIds: z.array(z.string().min(1).max(40)).max(10) }).strict(),
};

/** A whole text as one MP3: its sentences with their voices. */
export const mp3Schema = {
  body: z.object({ parts: z.array(speakSchema.body).min(1).max(1500) }).strict(),
};
export const mp3ParamsSchema = { params: z.object({ id: z.uuid() }) };
