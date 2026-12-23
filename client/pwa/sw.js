/* PrepMate service worker (W2-B, feature #10). Hand-written, no dependencies.
 * Built by pwa/vite-plugin-sw.js, which fills in the precache list and the build version below.
 *
 * - App shell: every built file is precached; navigations fall back to the cached index.html offline.
 * - Read-only API GETs (notes, topics, glossary, flashcard lists, …): network-first, cached per user in
 *   `prepmate-data-<userId>` (user id from the X-PrepMate-Scope request header set by the app).
 * - Never cached: /api/v1/auth/*, every non-GET request, requests without the scope header, and any
 *   response that is not a plain 200 (Set-Cookie headers are not visible to service workers, which
 *   is why auth endpoints are excluded by path).
 * - Updates wait until the page asks (SKIP_WAITING) so nobody is reloaded in the middle of an exam.
 */
const VERSION = '__BUILD_VERSION__';
const PRECACHE = __PRECACHE_MANIFEST__;
const SHELL_CACHE = `prepmate-shell-${VERSION}`;
const DATA_PREFIX = 'prepmate-data-';
const API_PREFIX = '/api/v1/';
const SCOPE_HEADER = 'X-PrepMate-Scope';

/** Read-only endpoints worth reading offline (path below /api/v1). Keep in sync with README/CONTRACT. */
const CACHEABLE_API = [
  /^subjects$/,
  /^subjects\/[a-f\d]{24}$/,
  /^subjects\/[a-f\d]{24}\/(cover|materials|topics|topic-notes|questions|plan|plan\/progress|flashcards|flashcards\/stats|exam-questions|mock-exams)$/,
  /^topics\/[a-f\d]{24}$/,
  // R3-A: cheat sheet and concept map (read-only, computed from the notes).
  /^subjects\/[a-f\d]{24}\/(cheatsheet|concept-map)$/,
  /^preferences$/,
  // W3 (#13): group list, group page and shared sets (read-only snapshots). Quiz rooms, invites,
  // leaderboards and practice runs are live data and are never cached.
  /^groups$/,
  /^groups\/[a-f\d]{24}(\/sets)?$/,
  /^shared-sets\/[a-f\d]{24}$/,
  // R3-B: public facts for the privacy policy / terms pages (operator, data location, engine).
  /^site-info$/,
  // R3-C: local-AI translations / simple explanations (read-only; the run status is live, not cached).
  /^subjects\/[a-f\d]{24}\/translations$/,
];

const offlineJson = (message, status = 503) =>
  new Response(JSON.stringify({ error: { message, code: 'OFFLINE' } }), {
    status,
    headers: { 'Content-Type': 'application/json', 'X-PrepMate-Offline': '1' },
  });

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) => cache.addAll(PRECACHE.map((url) => new Request(url, { cache: 'reload' })))),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((key) => key.startsWith('prepmate-shell-') && key !== SHELL_CACHE).map((key) => caches.delete(key)));
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting();
  if (event.data?.type === 'CLEAR_USER_DATA') {
    event.waitUntil(
      caches.keys().then((keys) => Promise.all(keys.filter((key) => key.startsWith(DATA_PREFIX)).map((key) => caches.delete(key)))),
    );
  }
});

const isCacheableApi = (path) => CACHEABLE_API.some((pattern) => pattern.test(path));

// Tells open pages when the server stops/starts answering (navigator.onLine misses "Wi-Fi without
// internet" and a server that is down). Pages show the offline banner from this as well.
let networkOk = true;
function reportNetwork(ok, clientId) {
  const changed = ok !== networkOk;
  networkOk = ok;
  const message = { type: 'NETWORK_STATUS', online: ok };
  if (changed) {
    self.clients.matchAll({ type: 'window' }).then((clients) => clients.forEach((c) => c.postMessage(message)));
  } else if (!ok && clientId) {
    // A page that loaded while offline missed the change: tell it directly.
    self.clients.get(clientId).then((client) => client?.postMessage(message));
  }
}
const tracked = (request, clientId) =>
  fetch(request).then(
    (response) => {
      reportNetwork(true, clientId);
      return response;
    },
    (error) => {
      reportNetwork(false, clientId);
      throw error;
    },
  );

async function apiNetworkFirst(request, scope, clientId) {
  const cacheName = `${DATA_PREFIX}${scope}`;
  const key = new Request(new URL(request.url).href, { method: 'GET' }); // no auth header in the key
  try {
    const response = await tracked(request, clientId);
    const cacheControl = response.headers.get('Cache-Control') || '';
    if (response.status === 200 && response.type === 'basic' && !/no-store/i.test(cacheControl)) {
      const copy = response.clone();
      caches.open(cacheName).then((cache) => cache.put(key, copy));
    } else if (response.status === 401 || response.status === 404) {
      caches.open(cacheName).then((cache) => cache.delete(key));
    }
    return response;
  } catch {
    const cache = await caches.open(cacheName);
    const cached = await cache.match(key);
    if (cached) {
      const headers = new Headers(cached.headers);
      headers.set('X-PrepMate-Offline', '1');
      return new Response(cached.body, { status: 200, headers });
    }
    return offlineJson('You are offline and this page has not been saved on this device yet. Open it once while online to read it offline.');
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return; // mutations go straight to the network (and fail offline)
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname.startsWith(API_PREFIX)) {
    const path = url.pathname.slice(API_PREFIX.length);
    const scope = request.headers.get(SCOPE_HEADER) || '';
    if (path.startsWith('auth/') || !/^[a-f\d]{24}$/i.test(scope) || !isCacheableApi(path)) {
      // Not cacheable: network only, with a JSON answer instead of a network error when offline.
      event.respondWith(tracked(request, event.clientId).catch(() => offlineJson('You are offline. This needs an internet connection.')));
      return;
    }
    event.respondWith(apiNetworkFirst(request, scope, event.clientId));
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith(
      tracked(request).catch(async () => (await caches.match('/index.html', { cacheName: SHELL_CACHE })) || Response.error()),
    );
    return;
  }

  event.respondWith(
    caches.match(request, { cacheName: SHELL_CACHE }).then((cached) => cached || fetch(request)),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  let target = new URL('/dashboard', self.location.origin).href;
  try {
    const parsed = new URL(event.notification.data?.url || '/dashboard', self.location.origin);
    if (parsed.origin === self.location.origin) target = parsed.href;
  } catch {
    // Fall back to /dashboard on malformed notification URLs
  }
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const existing = windows.find((client) => client.url.startsWith(self.location.origin));
      if (existing) {
        await existing.focus();
        if ('navigate' in existing && existing.url !== target) existing.navigate(target).catch(() => {});
        return;
      }
      await self.clients.openWindow(target);
    })(),
  );
});
