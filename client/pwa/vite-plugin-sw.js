import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/**
 * Builds the hand-written service worker (pwa/sw.js) into dist/sw.js (W2-B, feature #10): injects the
 * list of emitted files to precache and a build version (hash of that list), so every deploy with
 * changed files produces a new worker and triggers the "New version available" prompt.
 * Dev server: nothing is registered (see src/pwa/register.js).
 */
const SKIP = [/\.map$/, /^sw\.js$/, /^stats\.html$/];

export function serviceWorkerPlugin() {
  const source = fileURLToPath(new URL('./sw.js', import.meta.url));
  return {
    name: 'prepmate-service-worker',
    apply: 'build',
    generateBundle(_options, bundle) {
      const files = Object.keys(bundle).filter((name) => !SKIP.some((re) => re.test(name)));
      const urls = ['/index.html', ...files.map((name) => `/${name}`)];
      // public/ files are copied by Vite outside the bundle: list the ones the shell needs.
      for (const extra of ['/favicon.svg', '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png', '/icons/badge-72.png']) {
        if (!urls.includes(extra)) urls.push(extra);
      }
      const hash = createHash('sha256');
      for (const name of files.sort()) {
        const chunk = bundle[name];
        hash.update(name);
        hash.update(chunk.type === 'chunk' ? chunk.code : chunk.source);
      }
      hash.update(readFileSync(source));
      const version = hash.digest('hex').slice(0, 12);
      const code = readFileSync(source, 'utf8')
        .replace("const VERSION = '__BUILD_VERSION__';", `const VERSION = '${version}';`)
        .replace('const PRECACHE = __PRECACHE_MANIFEST__;', `const PRECACHE = ${JSON.stringify([...new Set(urls)])};`);
      if (code.includes('__PRECACHE_MANIFEST__') || code.includes('__BUILD_VERSION__')) this.error('sw.js placeholders were not replaced');
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: code });
    },
  };
}
