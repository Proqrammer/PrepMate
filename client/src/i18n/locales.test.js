import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { UI_LANGUAGES } from './core.js';
import { parseRich } from './rich.js';
import { usedKeys } from './testing/scan.js';

const FORMS = ['zero', 'one', 'two', 'few', 'many', 'other'];
const isPlural = (value) => typeof value === 'object' && 'other' in value && Object.keys(value).every((key) => FORMS.includes(key));

function flatten(tree, prefix = '', out = new Map()) {
  for (const [key, value] of Object.entries(tree)) {
    if (typeof value === 'string' || isPlural(value)) out.set(prefix + key, value);
    else flatten(value, `${prefix}${key}.`, out);
  }
  return out;
}

const locales = {};
for (const { code } of UI_LANGUAGES) {
  const [main, legal] = await Promise.all([import(`./locales/${code}/index.js`), import(`./locales/${code}/legal.js`)]);
  locales[code] = flatten({ ...main.default, legal: legal.default });
}
const variants = (value) => (typeof value === 'string' ? [value] : Object.values(value));
const placeholders = (text) => [...new Set(text.match(/\{\w+\}/g) ?? [])].sort();
const tags = (text) => (text.match(/<\/?\w+>/g) ?? []).sort();

describe('translations (en, az, tr, lt)', () => {
  const english = locales.en;

  for (const { code, tag } of UI_LANGUAGES) {
    it(`${code}: has exactly the English keys`, () => {
      assert.deepEqual([...english.keys()].filter((key) => !locales[code].has(key)), [], 'missing');
      assert.deepEqual([...locales[code].keys()].filter((key) => !english.has(key)), [], 'extra');
    });

    it(`${code}: no empty text, same placeholders and tags as English`, () => {
      for (const [key, value] of locales[code]) {
        // English texts of server.* are also patterns with parts that have no translation of their own.
        const allowed = placeholders(variants(english.get(key)).join(' '));
        for (const text of variants(value)) {
          assert.ok(text.trim(), `${code} ${key} is empty`);
          const own = placeholders(text);
          if (key === 'server.limits.minutes' || key === 'server.limits.materials') assert.ok(own.every((name) => allowed.includes(name)), key);
          else assert.deepEqual(own, allowed, `${code} ${key}`);
          assert.deepEqual(tags(text), tags(variants(english.get(key))[0]), `${code} ${key}`);
          parseRich(text); // throws on unbalanced tags
        }
      }
    });

    it(`${code}: plural forms are complete`, () => {
      const categories = new Intl.PluralRules(tag).resolvedOptions().pluralCategories.sort();
      for (const [key, value] of locales[code]) {
        if (typeof value === 'object') {
          assert.deepEqual(Object.keys(value).sort(), categories, `${code} ${key}`);
        } else if (typeof english.get(key) === 'object' && english.get(key).other.includes('{count}')) {
          // Azerbaijani and Turkish keep the noun singular after a number: one text is enough. Lithuanian
          // may use one text when the number stands apart ("Atsakyta: 5").
          assert.ok(code === 'az' || code === 'tr' || /[:(–] ?\{count\}|(?:iš|apie|per|po|iki|dar|bent|kaip|prieš) \{count\}|\{count\}(?:\)|\/|×| (?:iš|min|s|val|k|d|tšk|GB|MB|KB))/.test(value), `${code} ${key}: ${value}`);
        }
      }
    });
  }

  it('az has no Turkish spellings, tr no Azerbaijani letters', () => {
    const turkish = /(?<!\p{L})(için|değil|dosya\w*|sınav\w*|deneme|soru(?:su|lar\w*|nuz\w*|nun)?|kaydet\w*|düzenle\w*|yükleniyor|veya|gibi|şu|hesap|giriş yap\w*|notlar\w*|ders notu)(?!\p{L})/iu;
    for (const [key, value] of locales.az) for (const text of variants(value)) assert.ok(!turkish.test(text), `az ${key}: ${text}`);
    for (const [key, value] of locales.tr) for (const text of variants(value)) assert.ok(!/[əƏ]|(?<!\p{L})(və|ilə|üçün|olar|deyil|yoxdur|sual\w*|imtahan\w*)(?!\p{L})/iu.test(text), `tr ${key}: ${text}`);
  });

  it('every key used in the code exists, and every key is used', () => {
    const { exact, prefixes } = usedKeys();
    const namespaces = new Set([...english.keys()].map((key) => key.split('.')[0]));
    const unknown = [...exact].filter(([key]) => namespaces.has(key.split('.')[0]) && !english.has(key) && !/\.(js|jsx|css|mdx?|svg|ics)$/.test(key));
    assert.deepEqual(unknown, []);
    for (const [prefix, file] of prefixes) assert.ok([...english.keys()].some((key) => key.startsWith(prefix)), `${file}: no key starts with "${prefix}"`);
    const unused = [...english.keys()].filter((key) => !exact.has(key) && ![...prefixes.keys()].some((prefix) => prefix && key.startsWith(prefix)));
    assert.deepEqual(unused, []);
  });
});
