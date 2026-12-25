/**
 * Google allows only paid plans for an app that people in the EEA, Switzerland or the United Kingdom use
 * (https://ai.google.dev/gemini-api/terms). So with a free plan on a public address the online AI works only for requests
 * from other countries; an unknown country counts as one of these. At home (localhost) nothing is checked.
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import { env } from '../../config/env.js';

const PAID_ONLY = new Set(
  (
    'AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE ' + // European Union
    'AX GF GP MF MQ RE YT ' + // its regions with a code of their own
    'IS LI NO CH GB'
  ).split(' '),
);
const country = new AsyncLocalStorage();

/** Vercel writes the country of the visitor into this header and replaces one that the visitor sends. */
export const rememberCountry = (req, res, next) => country.run(String(req.headers['x-vercel-ip-country'] ?? '').toUpperCase(), next);

export const regionAllowsAnswerAi = () => {
  if (!env.ANSWER_AI_FREE_ONLINE) return true;
  const code = country.getStore();
  return /^[A-Z]{2}$/.test(code ?? '') && !PAID_ONLY.has(code);
};
