(() => {
  'use strict';

  // v1.10.14 game boot. GameBoot.ready resolves once the game may start:
  //  1. Browser: only the browsers the server lists in body[data-browsers] (production: Google Chrome) get past this;
  //     the rest see one line asking for Chrome and the game never starts.
  //  2. Resources: the server puts the pack manifest in this page (#assetManifest: on/off, pack version, every file with
  //     a content-hash revision). The page itself is never cached, so the switch and the list are always the server's
  //     latest and always match the code.
  //     v1.10.22 캐시 구조 v2: every file lives in ONE cache, `gc-res:files`, keyed `url?rev=<content hash>`. A key's
  //     content never changes, so an update only downloads the new or changed files into it (hash-checked before they
  //     are stored) -- nothing is copied, and storage needs the new files, not a second copy of the pack. Once every
  //     file of this manifest is there, the pointer in the meta cache (`/active`, the same shape as v1.10.14, so a
  //     worker of that version still finds the files) names this version, and only then are keys no manifest file
  //     uses deleted. A failed update leaves what was there plus any complete new files -- the pointer and every key
  //     the previous version used stay. Preparing and cleaning up run under one Web Lock, so tabs of the same profile
  //     take turns (the second finds the files the first stored). A pack cache of v1.10.14-21 (`gc-res:pack:*`) is
  //     moved over once, locally, and deleted.
  //  3. Pre-flight before any download (preflight): storage may be capped or refused (e.g. company PCs), so a build
  //     only starts when the browser's features, its quota with a safety margin and a real test write all allow it.
  //  4. The worker must be in control of this page (v1.10.22): a registered worker is not enough -- until the page is
  //     controlled, `?rev=` requests would quietly go to the server. If that does not happen within CONTROL_TIMEOUT the
  //     game does not start. There is no per-file server fallback; ASSET_CACHE=off is the only way back to it.
  //  Any failure: the game does not start, one short line + a retry button; nothing retries by itself.
  //  5. Off switch (server ASSET_CACHE=off): this page unregisters the worker, deletes only the `gc-res:*` caches and
  //     the game loads its assets from the server as before v1.10.14.
  // public/sw.js answers `?rev=` requests from the cache the pointer names. Code before v1.10.14 never asks for such
  // URLs, so a worker left behind by a rollback is inert, and it removes itself once the server no longer knows
  // /asset-cache.json.
  const PREFIX = 'gc-res:';
  const META = `${PREFIX}meta`;
  const FILES = `${PREFIX}files`;
  const LEGACY_PACK = `${PREFIX}pack:`;
  const PROBE = `${PREFIX}probe`;
  const LOCK = `${PREFIX}prepare`;
  const PARALLEL = 6;
  const CONTROL_TIMEOUT = 10000;
  // Peak storage of an update: the files to download (and, once, a legacy pack's files moved over) + the PARALLEL
  // largest downloads in flight while being written + per-entry bookkeeping + a reserve that keeps the site off its
  // quota edge (other site data, browser index files): a tenth of the new data, at least RESERVE_MIN.
  const ENTRY_OVERHEAD = 8 * 1024;
  const RESERVE_MIN = 16 * 1024 * 1024;
  const STORAGE_FAILED = '게임 리소스를 저장할 수 없습니다';
  // 1.10.467 로딩 화면 c (결정 181): a file whose download hangs (U2 CI: the pack stuck at 98%) -- 20 s with no byte of it (a slow
  // file still coming is not hanging: each chunk restarts the 20 s), then again, twice; still hanging: left out (the worker fetches it from the server when the game asks for it)
  // and the game goes in with one line. More than SKIP_MAX left out is a broken network: the retry screen as before.
  const FILE_TIMEOUT = (() => { try { return Number(localStorage.getItem('gc.testFileTimeout')) || 20000; } catch { return 20000; } })(); /* (tests: a short one) */ const FILE_RETRIES = 2; const SKIP_MAX = 3;
  const stalls = []; const skipped = new Set(); // (each try that failed: url, try, ms, why -- for the console and the report)
  const progressNow = { done: 0, total: 0, files: 0, finished: false, start: 0, end: 0 }; // (the loading cover's 「받기」 stage)
  const view = document.getElementById('bootView');
  const title = document.getElementById('bootTitle');
  const percent = document.getElementById('bootPercent');
  const bar = document.getElementById('bootBar');
  const fill = document.getElementById('bootBarFill');
  const retry = document.getElementById('bootRetry');

  let manifest = { enabled: false, version: '', assets: [] };
  const manifestEl = document.getElementById('assetManifest');
  try { manifest = { ...manifest, ...JSON.parse(manifestEl?.textContent || '') }; } catch {}
  manifestEl?.remove(); // read once; the page markup stays free of file lists (spectator checks scan it for card names)
  const revs = new Map(manifest.enabled ? manifest.assets.map(asset => [asset.url, asset.rev]) : []);
  const keyOf = asset => `${asset.url}?rev=${asset.rev}`;
  const pathOf = request => { const url = new URL(request.url); return url.pathname + url.search; };
  // The URL the game should use for a pack asset; unknown paths, and every path while the cache is off, are unchanged.
  const assetUrl = path => (revs.has(path) ? `${path}?rev=${revs.get(path)}` : path);

  function show(text, { progress = null, canRetry = false } = {}) {
    view.classList.remove('hidden');
    title.textContent = text;
    percent.classList.toggle('hidden', progress === null);
    bar.classList.toggle('hidden', progress === null);
    if (progress !== null) { percent.textContent = `${Math.floor(progress * 100)}%`; fill.style.width = `${progress * 100}%`; }
    retry.classList.toggle('hidden', !canRetry);
  }

  function browserAllowed() {
    const allowed = String(document.body.dataset.browsers || 'chrome').split(/\s+/);
    const kind = window.BrowserGate.classifyBrowser({ brands: navigator.userAgentData?.brands, ua: navigator.userAgent, vendor: navigator.vendor });
    return allowed.includes(kind);
  }

  const cacheSupported = () => window.isSecureContext && 'serviceWorker' in navigator && 'caches' in window
    && Boolean(crypto?.subtle) && typeof navigator.storage?.estimate === 'function' && typeof navigator.locks?.request === 'function';
  const storageError = message => Object.assign(new Error(message), { storage: true });

  function requiredBytes(copy, download) {
    const sizes = download.map(asset => asset.size).sort((a, b) => b - a);
    const build = [...copy, ...download].reduce((sum, asset) => sum + asset.size, 0);
    const inFlight = sizes.slice(0, PARALLEL).reduce((sum, n) => sum + n, 0);
    return build + inFlight + (copy.length + download.length) * ENTRY_OVERHEAD + Math.max(RESERVE_MIN, build / 10);
  }

  // Quota with the safety margin, a best-effort persist() (a refusal is fine), then a real write -> read -> delete of
  // a small block in its own cache, so storage that exists but refuses data fails here and not mid-download.
  async function preflight(copy, download) {
    const { quota = 0, usage = 0 } = await navigator.storage.estimate();
    const required = requiredBytes(copy, download);
    if (quota - usage < required) throw storageError(`free ${quota - usage} < required ${required}`);
    try { if (!(await navigator.storage.persisted?.())) await navigator.storage.persist?.(); } catch {}
    const block = new Uint8Array(64 * 1024).map((_, i) => i % 251);
    try {
      const cache = await caches.open(PROBE);
      await cache.put('/__storage-probe', new Response(block));
      const back = new Uint8Array(await (await cache.match('/__storage-probe')).arrayBuffer());
      if (back.length !== block.length || back.some((v, i) => v !== block[i])) throw new Error('read back differs');
    } catch (error) { throw storageError(`write test: ${error?.message || error}`); }
    finally { await caches.delete(PROBE).catch(() => {}); }
  }

  async function sha16(buffer) {
    const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', buffer));
    return Array.from(bytes.slice(0, 8), b => b.toString(16).padStart(2, '0')).join('');
  }

  // Network and content failures are plain errors; a refused write (quota, policy) is a storage error.
  async function downloadOnce(cache, asset, signal, alive = () => {}) {
    const key = keyOf(asset);
    const response = await fetch(key, { cache: 'no-cache', credentials: 'same-origin', signal });
    if (!response.ok) throw new Error(`${asset.url} ${response.status}`);
    alive(); const parts = []; let length = 0; const reader = response.body.getReader(); /* (read in chunks: each one says it is still coming) */
    for (;;) { const { done, value } = await reader.read(); if (done) break; parts.push(value); length += value.length; alive(); }
    const body = new Uint8Array(length); { let at = 0; for (const p of parts) { body.set(p, at); at += p.length; } }
    const type = response.headers.get('Content-Type') || 'application/octet-stream';
    if (await sha16(body) !== asset.rev) throw new Error(`${asset.url} revision mismatch`);
    await store(cache, key, new Response(body, { headers: { 'Content-Type': type } }));
  }
  async function download(cache, asset, signal) {
    for (let attempt = 1; ; attempt += 1) {
      const t0 = performance.now(); const own = new AbortController(); const stop = () => own.abort(signal.reason);
      let timer = 0; const alive = () => { clearTimeout(timer); timer = setTimeout(() => own.abort(new Error('timeout')), FILE_TIMEOUT); }; alive();
      signal?.addEventListener('abort', stop, { once: true });
      try { await downloadOnce(cache, asset, own.signal, alive); return; }
      catch (error) {
        if (signal?.aborted || error?.storage) throw error;
        const why = own.signal.aborted ? 'timeout' : String(error?.message || error).slice(0, 80);
        stalls.push({ url: asset.url, attempt, ms: Math.round(performance.now() - t0), why }); console.warn('게임 리소스 받기 실패:', asset.url, attempt, why);
        if (attempt > FILE_RETRIES) { if (why !== 'timeout') throw error; skipped.add(keyOf(asset)); if (skipped.size > SKIP_MAX) throw error; return; } /* (only a hang is left out; a refused or cut connection fails as before) */
      } finally { clearTimeout(timer); signal?.removeEventListener('abort', stop); }
    }
  }
  async function store(cache, key, response) {
    try { await cache.put(key, response); } catch (error) { throw storageError(`write ${key}: ${error?.message || error}`); }
  }

  async function legacyPacks() { return (await caches.keys()).filter(name => name.startsWith(LEGACY_PACK)); }

  // v1.10.25 groups (lib/asset-manifest.js): the required ones (core and the whole island) before the game starts,
  // the rest when used. A manifest without groups makes everything required.
  const requiredGroups = new Set(manifest.required || ['core']);
  const required = manifest.assets.filter(asset => requiredGroups.has(asset.group || 'core'));

  // PARALLEL downloads into the file cache; the first failure stops the rest and is thrown
  async function downloadAll(files, list, onDone = () => {}) {
    let failed = false;
    const abort = new AbortController();
    const queue = [...list];
    await Promise.all(Array.from({ length: Math.min(PARALLEL, queue.length) }, async () => {
      while (queue.length && !failed) {
        const asset = queue.shift();
        try { await download(files, asset, abort.signal); } catch (error) { if (!failed) { failed = true; abort.abort(); } throw error; }
        onDone(asset.size);
      }
    }));
  }

  // A group used by only some players (a game's cards, a skin's files), fetched in the background when it is about to
  // be needed -- e.g. on entering that game's room. Same lock, same hash check; it never blocks or shows anything, and
  // a failure only means the worker fetches those files when they are asked for. Once per group per page.
  const prefetched = new Map();
  function prefetch(group) {
    if (!manifest.enabled || !cacheSupported() || prefetched.has(group)) return prefetched.get(group) || Promise.resolve();
    const list = manifest.assets.filter(asset => asset.group === group);
    const job = (async () => {
      await ready;
      await navigator.locks.request(LOCK, async () => {
        const files = await caches.open(FILES);
        const have = new Set((await files.keys()).map(pathOf));
        const missing = list.filter(asset => !have.has(keyOf(asset)));
        if (!missing.length) return;
        const { quota = 0, usage = 0 } = await navigator.storage.estimate();
        if (quota - usage < requiredBytes([], missing)) return; // not now; the worker fetches them when asked
        await downloadAll(files, missing);
      });
    })().catch(error => console.warn('게임 리소스 미리 받기 실패:', group, error));
    prefetched.set(group, job);
    return job;
  }

  // 1.10.468 (결정 190 A): the groups left for after the first entry (manifest.after: the island's other files) -- once the scene is
  // ready and 5 s on, their keys to the worker (sw.js fillFiles: a few at a time, off this busy thread, checked and kept as any
  // request), paused while the page is hidden (a phone's data, its battery). A file the scene asks for meanwhile (walking near a
  // place pulls it at once) is fetched by the worker then and there.
  const fillNow = { total: 0, left: 0, done: false };
  let filling = null;
  function fillAfter() {
    if (filling) return filling;
    const after = new Set(manifest.after || []);
    filling = (async () => {
      await ready;
      const worker = navigator.serviceWorker?.controller;
      if (!manifest.enabled || !cacheSupported() || !after.size || !worker) return;
      const have = new Set((await (await caches.open(FILES)).keys()).map(pathOf));
      const keys = manifest.assets.filter(asset => after.has(asset.group) && !have.has(keyOf(asset))).map(keyOf);
      const { quota = 0, usage = 0 } = await navigator.storage.estimate();
      if (!keys.length || quota - usage < requiredBytes([], manifest.assets.filter(asset => after.has(asset.group) && !have.has(keyOf(asset))))) return; // not now; the worker fetches them when asked
      Object.assign(fillNow, { total: keys.length, left: keys.length });
      const end = new Promise(resolve => navigator.serviceWorker.addEventListener('message', event => {
        if (event.data?.type !== 'gc-fill') return; fillNow.left = event.data.left; if (event.data.done) resolve();
      }));
      const pause = () => { const w = navigator.serviceWorker.controller || worker; w.postMessage({ type: 'gc-fill-pause' }); if (!document.hidden) w.postMessage({ type: 'gc-fill', keys }); }; /* (the worker looks at every tab: paused while none is shown; shown again, the list again -- a worker stopped meanwhile (minutes in the background) starts over from what is not kept, a running one adds none twice) */
      document.addEventListener('visibilitychange', pause);
      pause(); /* (the list now if shown, else once shown) */
      await end; document.removeEventListener('visibilitychange', pause);
    })().catch(error => console.warn('게임 리소스 나중에 받기 실패:', error)).finally(() => { fillNow.done = true; });
    return filling;
  }

  // One tab at a time (Web Lock): bring gc-res:files up to this manifest, then point at it, then drop unused keys.
  async function syncFiles() {
    if (!cacheSupported()) throw storageError('Service Worker / Cache Storage / storage estimate / Web Locks unavailable');
    return navigator.locks.request(LOCK, async () => {
      let files; let pointer = null; const have = new Set(); let legacy = [];
      try {
        files = await caches.open(FILES);
        for (const request of await files.keys()) have.add(pathOf(request));
        const hit = await caches.match('/active', { cacheName: META });
        pointer = hit ? await hit.json() : null;
        legacy = await legacyPacks();
      } catch (error) { throw storageError(`open: ${error?.message || error}`); }

      const wanted = required.map(keyOf);
      // a v1.10.14-21 pack: its files are the same keys, so they are moved over locally instead of downloaded again
      // (any group's -- it is free); of the rest only the required groups are downloaded now
      const sources = new Map();
      for (const name of legacy) {
        const pack = await caches.open(name);
        for (const request of await pack.keys()) sources.set(pathOf(request), pack);
      }
      const move = manifest.assets.filter(asset => !have.has(keyOf(asset)) && sources.has(keyOf(asset)));
      const fetchList = required.filter(asset => !have.has(keyOf(asset)) && !sources.has(keyOf(asset)));
      if (move.length || fetchList.length) {
        await preflight(move, fetchList);
        const total = [...move, ...fetchList].reduce((sum, asset) => sum + asset.size, 0);
        Object.assign(progressNow, { done: 0, total, files: move.length + fetchList.length, start: Math.round(performance.now()) });
        let done = 0; let over = false; // over: a download still in flight after a failure must not cover the retry screen
        const progress = () => { if (!over) show('게임 리소스 준비 중', { progress: total ? done / total : 1 }); };
        const timer = setTimeout(progress, 250); // a small update finishes before anything is shown
        try {
          for (const asset of move) {
            const hit = await sources.get(keyOf(asset)).match(keyOf(asset));
            if (hit) { await store(files, keyOf(asset), hit); done += asset.size; } else if (required.includes(asset)) fetchList.push(asset);
          }
          await downloadAll(files, fetchList, size => { done += size; progressNow.done = done; if (!view.classList.contains('hidden')) progress(); });
        } finally { clearTimeout(timer); over = true; }
      }
      const got = new Set((await files.keys()).map(pathOf));
      if (!wanted.every(key => got.has(key) || skipped.has(key))) throw new Error('files incomplete');
      if (pointer?.version !== manifest.version || pointer?.cache !== FILES) {
        await store(await caches.open(META), '/active', new Response(JSON.stringify({ version: manifest.version, cache: FILES })));
      }
      // only now, with this version complete and pointed at: keys no file of it uses (a file of a group fetched when used
      // stays while the manifest has it), and the old pack caches
      const keep = new Set(manifest.assets.map(keyOf));
      for (const request of await files.keys()) if (!keep.has(pathOf(request))) await files.delete(request);
      for (const name of legacy) await caches.delete(name);
    });
  }

  // The page must be controlled by our worker. A first visit gets there by the worker's clients.claim() on activation;
  // a page loaded past the worker (a hard reload) asks the active worker to claim it.
  async function controlled() {
    if (navigator.serviceWorker.controller) return;
    const changed = new Promise(resolve => navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true }));
    let timer;
    const timeout = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Service Worker not in control')), CONTROL_TIMEOUT); });
    try {
      await Promise.race([(async () => {
        const registration = await navigator.serviceWorker.register('/sw.js');
        await navigator.serviceWorker.ready;
        if (!navigator.serviceWorker.controller) registration.active?.postMessage('claim');
        if (!navigator.serviceWorker.controller) await changed;
      })(), timeout]);
    } finally { clearTimeout(timer); }
  }

  // The server has the cache off: back to plain server loading. Only this feature's worker and caches are removed.
  async function disable() {
    try {
      for (const registration of await navigator.serviceWorker.getRegistrations()) {
        const script = (registration.active || registration.waiting || registration.installing)?.scriptURL;
        if (script && new URL(script).pathname === '/sw.js' && !await registration.pushManager?.getSubscription().catch(() => null)) await registration.unregister(); // (v1.10.210: kept while it carries the messenger's notices)
      }
    } catch {}
    try { for (const name of await caches.keys()) if (name.startsWith(PREFIX)) await caches.delete(name); } catch {}
  }

  async function prepare() {
    if (!manifest.enabled) return disable();
    if (!manifest.assets.length) return;
    navigator.serviceWorker?.register('/sw.js').catch(() => {}); // early; controlled() waits for it and reports a failure
    for (;;) {
      try { await syncFiles(); await controlled(); return; }
      catch (error) {
        console.warn('게임 리소스 준비 실패:', error);
        show(error?.storage ? STORAGE_FAILED : '게임 리소스 준비 실패', { canRetry: true });
        await new Promise(resolve => retry.addEventListener('click', resolve, { once: true }));
        show('게임 리소스 준비 중', { progress: 0 }); skipped.clear();
      }
    }
  }

  const ready = browserAllowed()
    ? prepare().then(() => { view.classList.add('hidden'); Object.assign(progressNow, { finished: true, end: Math.round(performance.now()) }); })
    : (show('Google Chrome으로 접속해 주세요 (아이폰은 Safari·Chrome)'), new Promise(() => {}));

  ready.then(() => { const wait = setInterval(() => { const cover = document.getElementById('loadingCover'); if (window.PlazaReady?.()?.ready && (window.LoadingTimes?.lifted || !cover || cover.classList.contains('hidden'))) { clearInterval(wait); /* (475 Codex 461-470 b-5: once the entry's cover is off -- not while its last models still come) */ setTimeout(fillAfter, 5000); } }, 1000); }); /* (468: after the first entry) */
  window.GameBoot = { ready, assetUrl, manifest, prefetch, fill: fillAfter, filled: () => ({ ...fillNow }), progress: () => ({ ...progressNow }), stalls, skipped: () => skipped.size };
})();
