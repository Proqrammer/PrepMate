import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createUrlCache } from './urlCache.js';

const setup = ({ max = 2, load = async (name) => name } = {}) => {
  const loaded = [];
  const revoked = [];
  const cache = createUrlCache({
    max,
    load: (name) => {
      loaded.push(name);
      return load(name);
    },
    createUrl: (blob) => `blob:${blob}`,
    revokeUrl: (url) => revoked.push(url),
  });
  return { cache, loaded, revoked };
};
const settle = () => new Promise((resolve) => setImmediate(resolve));

describe('cache of picture URLs', () => {
  it('loads a picture once and drops the least recently used one', async () => {
    const { cache, loaded, revoked } = setup();
    for (const name of ['a', 'b', 'a', 'c']) {
      const { url, release } = cache.take(name, name);
      assert.equal(await url, `blob:${name}`);
      release();
    }
    await settle();
    assert.deepEqual(loaded, ['a', 'b', 'c']);
    assert.deepEqual(revoked, ['blob:b']);
    assert.equal(cache.size, 2);
  });

  it('keeps pictures that are on screen, also above the limit', async () => {
    const { cache, revoked } = setup({ max: 1 });
    const first = cache.take('a', 'a');
    const second = cache.take('b', 'b');
    await settle();
    assert.deepEqual(revoked, []);
    first.release();
    first.release(); // a second call changes nothing
    await settle();
    assert.deepEqual(revoked, ['blob:a']);
    second.release();
    assert.equal(cache.size, 1);
  });

  it('asks again after a failure and forgets everything on clear', async () => {
    let fail = true;
    const { cache, loaded, revoked } = setup({ load: async (name) => { if (fail) throw new Error('offline'); return name; } });
    const failed = cache.take('a', 'a');
    await assert.rejects(failed.url);
    failed.release();
    fail = false;
    const { url, release } = cache.take('a', 'a');
    assert.equal(await url, 'blob:a');
    release();
    assert.deepEqual(loaded, ['a', 'a']);
    cache.clear();
    await settle();
    assert.deepEqual(revoked, ['blob:a']);
    assert.equal(cache.size, 0);
  });
});
