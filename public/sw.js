'use strict';

// v1.10.14 game resource worker (public/game-boot.js builds the packs).
// Version rules: it only answers same-origin GET requests carrying `?rev=<content hash>`, which only game-boot.js
// (v1.10.14+) produces, and only from the pack the meta pointer names as active; a miss goes to the network. HTML, app
// code, API calls and event streams are never touched, so any page version -- older or newer than this worker --
// keeps its normal network/HTTP-cache behaviour, and a new worker replaces the old one at once (skipWaiting + claim).
// Rollback: when the server no longer serves /asset-cache.json (a deploy from before this feature) or says the cache
// is off (ASSET_CACHE=off), the worker deletes the `gc-res:*` caches and unregisters itself. Checked on every page load
// (one tiny no-store request); network trouble changes nothing.
const PREFIX = 'gc-res:';
const META = `${PREFIX}meta`;

self.addEventListener('install', event => {
  // Chrome 123+ static routing: game API traffic (actions, event streams) never wakes this worker up.
  if (event.addRoutes && typeof URLPattern === 'function') {
    event.waitUntil(event.addRoutes({ condition: { urlPattern: new URLPattern({ pathname: '/api/*' }) }, source: 'network' }).catch(() => {}));
  }
  self.skipWaiting();
});
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
// v1.10.22: a page loaded past the worker (a hard reload) is not controlled; game-boot.js asks for control this way,
// since the game only starts in a controlled page
self.addEventListener('message', event => {
  const d = event.data;
  if (d === 'claim') event.waitUntil(self.clients.claim());
  else if (d?.type === 'gc-fill' && Array.isArray(d.keys)) event.waitUntil(fillFiles(d.keys, event.source));
  else if (d?.type === 'gc-fill-pause') { fillSeen += 1; for (const wake of fillWaiting.splice(0)) wake(); } /* (a tab shown or hidden: look again) */
});

// v1.10.210 메신저 알림 (gamecenter-notes docs/messenger-app-push-20261030.md 3절): the messenger's push and its tap, here in
// the app's own worker -- an icon badge set by a worker reaches only the apps inside its scope, so the old /messenger
// worker's never reached the island app's icon. A tap brings the messenger window forward on that room, else opens it.
if (typeof importScripts === 'function') importScripts('/messenger-alert.js');
self.addEventListener('push', event => {
  let d = {}; try { d = event.data?.json() || {}; } catch {}
  event.waitUntil((async () => {
    /* (1.10.352 사용자 「메신저에만 숫자 표시가 뜨게」: no badge from here -- a worker's badge reaches every app in its scope, the island
       app's icon too. The messenger window sets its own (a page's badge is its app's alone) and clears it at 0; the alert as before) */
    await self.registration.showNotification(d.title || '아일랜드 메신저', { body: d.body || '새 메시지가 왔어요.', tag: d.room || 'messenger', renotify: true, icon: '/icons/icon-192.png', badge: '/icons/badge-96.png', data: { room: d.room || null } });
  })());
});
self.addEventListener('notificationclick', event => {
  event.notification.close(); const room = event.notification.data?.room;
  event.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const open = wins.find(w => ['/messenger', '/messenger.html'].includes(new URL(w.url).pathname) && !new URL(w.url).searchParams.has('embed')); // (10절: the messenger app's own start_url too)
    if (open) { await open.focus(); open.postMessage({ room }); return; }
    await self.clients.openWindow(`/messenger.html${room ? `?room=${encodeURIComponent(room)}` : ''}`);
  })());
});
const pushKept = async () => Boolean(await self.registration.pushManager?.getSubscription().catch(() => null)); // (the cache off: a messenger notice still wanted keeps the worker)

async function checkServer() {
  let response;
  try { response = await fetch('/asset-cache.json', { cache: 'no-store' }); } catch { return; }
  if (response.status !== 404) {
    if (!response.ok) return;
    const body = await response.json().catch(() => null);
    if (body?.enabled !== false) return;
  }
  for (const name of await caches.keys()) if (name.startsWith(PREFIX)) await caches.delete(name);
  if (!await pushKept()) await self.registration.unregister();
}

async function activeCache() {
  const pointer = await caches.match('/active', { cacheName: META });
  const active = pointer && await pointer.json();
  return active?.cache && await caches.has(active.cache) ? caches.open(active.cache) : null;
}

async function fromActivePack(key) {
  return (await activeCache())?.match(key, { ignoreVary: true }) || null;
}

// v1.10.25 groups fetched when used (a game's cards, a skin's files): a `?rev=` file not stored yet is fetched and, once
// its content matches the revision in its URL, delivered and kept under that key. An old page must never receive the
// new deploy's bytes under an old revision, even if they would not be cached. HTTP errors remain HTTP errors.
// 1.10.468 검토: the island's first-scene files come this way now (not the page's pack) -- 467's rule here too: 20 s with no byte of
// it is a hang, tried again twice, then a network error (the scene goes on without that model; a slow file still coming is not one)
const FILE_QUIET_MS = 20000; const FILE_TRIES = 3;
async function verifiedResponse(request, rev) {
  for (let attempt = 1; ; attempt += 1) {
    const own = new AbortController(); let timer = 0; let unhook = null; const alive = () => { clearTimeout(timer); timer = setTimeout(() => own.abort(), FILE_QUIET_MS); };
    try {
      alive();
      /* (468 검토: the page giving up still stops it; 475 Codex 461-470 b-11: a browser with no AbortSignal.any too) */
      if (request.signal && !AbortSignal.any) { if (request.signal.aborted) own.abort(); else { const stop = () => own.abort(); request.signal.addEventListener('abort', stop, { once: true }); unhook = () => request.signal.removeEventListener('abort', stop); } } /* (네온: already given up -- stopped at once; the listener off after each try) */
      const signal = request.signal && AbortSignal.any ? AbortSignal.any([request.signal, own.signal]) : own.signal;
      const response = await fetch(new Request(request, { signal }));
      if (!response.ok) return response;
      if (response.type !== 'basic' || !/^[0-9a-f]{16}$/.test(rev || '')) throw new TypeError('Invalid resource revision');
      const reader = response.clone().body.getReader(); const parts = []; let length = 0;
      for (;;) { const { done, value } = await reader.read(); if (done) break; parts.push(value); length += value.length; alive(); }
      const body = new Uint8Array(length); { let at = 0; for (const p of parts) { body.set(p, at); at += p.length; } }
      const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', body));
      if (Array.from(digest.slice(0, 8), b => b.toString(16).padStart(2, '0')).join('') !== rev) throw new TypeError('Resource revision mismatch');
      return response;
    } catch (error) { if (!own.signal.aborted || request.signal?.aborted || attempt >= FILE_TRIES) throw error; } /* (the page gave up: no try again) */
    finally { clearTimeout(timer); unhook?.(); }
  }
}

// Nothing is kept before the page has prepared the cache. A refused write does not prevent verified delivery.
async function keep(key, response) {
  try {
    if (!response.ok) return;
    const cache = await activeCache();
    if (!cache) return;
    await cache.put(key, response);
  } catch {}
}

// 1.10.468 첫 입장 나중에 받기 (결정 190 A): the files left for after the first entry (game-boot.js fillAfter sends their keys) --
// FILL_AT_ONCE at a time here, off the page's thread (the page, busy drawing, managed ~3 a second); each as a request would be:
// from the pack, else fetched, checked against its revision, kept. One queue for every tab (a second tab's keys join it, none twice);
// paused while no game window is visible (a phone's data, its battery -- a tab hiding or showing says gc-fill-pause, and it looks
// again). The tabs hear how many are left (every 50) and the end. A worker stopped on the way leaves the rest to the next ask or visit.
const FILL_AT_ONCE = 3;
const fillQueue = []; const fillQueued = new Set(); const fillClients = new Set(); const fillWaiting = []; let fillRun = null; let fillLeft = 0;
let fillSeen = 0; /* (475 Codex 461-470 b-7: tabs shown or hidden so far -- one that came while the look was on its way is not slept through) */
const anyVisible = async () => (await self.clients.matchAll({ type: 'window' })).some(c => c.visibilityState === 'visible');
function fillSay(done) { for (const c of fillClients) try { c.postMessage({ type: 'gc-fill', left: fillLeft, done }); } catch {} }
function fillFiles(keys, client) {
  for (const key of keys) if (typeof key === 'string' && /^\/(?:assets|hwatu)\/[^?]+\?rev=[0-9a-f]{16}$/.test(key) && !fillQueued.has(key)) { fillQueued.add(key); fillQueue.push(key); fillLeft += 1; }
  if (client) fillClients.add(client);
  fillRun ||= Promise.all(Array.from({ length: FILL_AT_ONCE }, async () => {
    for (let key = fillQueue.shift(); key !== undefined; key = fillQueue.shift()) { /* (taken before any wait: two lines never share the last one) */
      for (;;) { const seen = fillSeen; if (await anyVisible()) break; if (seen === fillSeen) await new Promise(resolve => fillWaiting.push(resolve)); }
      try { if (!await fromActivePack(key)) await keep(key, await verifiedResponse(new Request(key), new URL(key, self.location.origin).searchParams.get('rev'))); } catch {}
      fillLeft -= 1; if (fillLeft % 50 === 0) fillSay(false);
    }
  })).then(() => { fillRun = null; fillQueued.clear(); fillSay(true); fillClients.clear(); });
  return fillRun;
}

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.mode === 'navigate') event.waitUntil(checkServer());
  if (request.method !== 'GET' || !url.searchParams.has('rev')) return;
  // Only public pack files may enter the resource cache. API responses, pages and executable code remain network
  // traffic even when a caller adds a revision query; complete transformation GLBs use this same lazy path.
  if (!/^\/(?:assets|hwatu)\//.test(url.pathname) || !/\.(?:json|svg|png|ico|webmanifest|glb|gltf|bin|jpe?g|webp|avif|wasm|pck)$/i.test(url.pathname)) return;
  const key = url.pathname + url.search;
  event.respondWith(fromActivePack(key).catch(() => null).then(hit => hit || verifiedResponse(request, url.searchParams.get('rev')).then(response => {
    event.waitUntil(keep(key, response.clone()));
    return response;
  })));
});
