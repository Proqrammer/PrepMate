import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { INLINE_SCRIPT_HASHES } from '../../src/config/inlineScripts.js';

const indexHtml = fileURLToPath(new URL('../../../client/index.html', import.meta.url));

describe('CSP hashes of inline scripts in client/index.html', { skip: !fs.existsSync(indexHtml) && 'client not present' }, () => {
  it('every inline script is allowed by the CSP (and nothing else is)', () => {
    const html = fs.readFileSync(indexHtml, 'utf8');
    const hashes = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map(
      (m) => `'sha256-${crypto.createHash('sha256').update(m[1]).digest('base64')}'`,
    );
    assert.ok(hashes.length >= 1, 'expected the theme script');
    assert.deepEqual([...INLINE_SCRIPT_HASHES].sort(), hashes.sort());
  });
});
