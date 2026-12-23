import { UI_LANGUAGES } from '../models/preferences.schema.js';
import { translateFixed } from '../services/local/translateFixed.js';

/**
 * The app sends the language of its interface as `Accept-Language`. `req.interfaceLanguage` is that language (undefined when it
 * is not one of ours), and the app's own sentences inside stored texts are answered in it.
 */
export function interfaceLanguage(req, res, next) {
  const code = String(req.headers['accept-language'] ?? '').slice(0, 2).toLowerCase();
  if (!UI_LANGUAGES.includes(code)) return next();
  req.interfaceLanguage = code;
  // No `Vary`: the offline cache of the app would then not find its pages after a change of language.
  const json = res.json.bind(res);
  res.json = (body) => {
    if (!body || typeof body !== 'object') return json(body);
    return res.type('json').send(JSON.stringify(body, (field, value) => translateFixed(field, value, code)));
  };
  return next();
}
