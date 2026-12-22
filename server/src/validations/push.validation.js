import { z } from 'zod';

const endpoint = z.url().max(1000);
const base64url = (max) => z.string().max(max).regex(/^[\w-]+=*$/);

export const subscribeSchema = {
  body: z.object({ endpoint, keys: z.object({ p256dh: base64url(200), auth: base64url(100) }), tz: z.string().max(64).optional() }).strict(),
};
export const endpointSchema = { body: z.object({ endpoint }).strict() };
