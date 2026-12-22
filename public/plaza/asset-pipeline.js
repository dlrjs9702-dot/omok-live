(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.AssetPipeline = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, () => {
  'use strict';

  // v1.10.15 고품질 에셋 파이프라인: the parts of the island's optional 3D-asset layer that need no Three.js -- which
  // registered asset a target uses, loading each file once, the Idle/Walk/Run choice, LOD distances per quality tier,
  // and the lazy front the scene talks to. The scene's procedural models stay the default: a target shows an external
  // model only when one is registered, enabled and loaded; anything else keeps the procedural visual. The Three.js
  // side (GLTFLoader, cloning, AnimationMixer, LOD objects) is public/plaza/asset-loader.js, loaded only when needed.

  // A registry entry (public/plaza/island-assets.js), all optional but a `url` or `seasons`:
  //   { url, seasons: { spring, summer, autumn, winter }, enabled, scale, rotationY, offset: [x, y, z], shadows,
  //     lod: [{ url, distance }], near, low: { seasons, url }, animations: { idle: 'Idle', walk: 'Walk', run: 'Run', ... },
  //     speeds: { walk, run } }
  // v1.10.17: `seasons` gives a file per season; the current season's file is used, then `url`, and without either
  // the target stays procedural. `near` (nature batches): within this of the player a copy shows the full model, beyond
  // it the entry's `low` file (v1.10.28; without one the full model at every distance).
  // `off` lists ids switched off at run time (server ISLAND_ASSETS_OFF; '*' = all).
  const SEASONS = ['spring', 'summer', 'autumn', 'winter'];
  function entryOf(registry, id, off = [], season = null) {
    const entry = registry && Object.prototype.hasOwnProperty.call(registry, id) ? registry[id] : null;
    if (!entry || entry.enabled === false || off.includes('*') || off.includes(id)) return null;
    const url = (season && typeof entry.seasons?.[season] === 'string' && entry.seasons[season]) || entry.url;
    if (typeof url !== 'string' || !url) return null;
    // v1.10.28 `low`: { seasons, url } of the same design simplified, for far copies (resolved like the main file)
    const low = entry.low;
    const lowUrl = (season && typeof low?.seasons?.[season] === 'string' && low.seasons[season]) || (typeof low?.url === 'string' && low.url) || null;
    return { ...entry, url, lowUrl };
  }
  // v1.10.28 High/Low hysteresis: a copy turns High inside `near` and back to Low only past near x HIGH_BAND, so standing
  // or walking at the edge never flickers between the two
  const HIGH_BAND = 1.1;
  const highState = (wasHigh, distance, near) => distance < (wasHigh ? near * HIGH_BAND : near);
  // The first usable entry among `ids`, most specific first (e.g. ['cottage.3', 'cottage']).
  function pick(registry, ids, off = [], season = null) {
    for (const id of [].concat(ids)) { const entry = entryOf(registry, id, off, season); if (entry) return { id, entry }; }
    return null;
  }
  // v1.10.27 게임 아일랜드 4계절 동시 존재·일일 회전: the season is no longer the whole island's (the v1.10.19 monthly
  // rule is gone) but each thing's -- the zone its place is in and the day (island-terrain.js seasonZoneAt / seasonDay /
  // zoneSeason). The neutral central plaza has no season of its own; its seasonal props show NEUTRAL_LOOK, the plain
  // green summer files, until neutral models exist.
  const NEUTRAL_LOOK = 'summer';
  // ids that could show a model in some season (so the loader is worth fetching)
  const enabledIds = (registry, off = []) => Object.keys(registry || {}).filter((id) => [null, ...SEASONS].some((season) => entryOf(registry, id, off, season)));

  // Every URL is fetched and parsed once; all targets asking for it share that one promise. A failure (404, a broken
  // file, a decoder error...) is reported once and resolves to null: the caller keeps its procedural visual.
  const RETRY_MS = 30000;
  function createLoadCache(load, onError, retryMs = RETRY_MS) {
    const byUrl = new Map(); const state = new Map(); // url -> 'loading' | 'loaded' | 'failed: <reason>'
    const asked = new Map(); let seq = 0; /* (387 P2: url -> when it was last asked, so a room counts only what it asked for) */
    return {
      get(url) {
        if (state.get(url) === 'loading') asked.set(url, ++seq); /* (#719 review: one the island asked for, still coming, asked again by the room -- the room's too) */
        if (!byUrl.has(url)) {
          state.set(url, 'loading'); asked.set(url, ++seq);
          byUrl.set(url, Promise.resolve().then(() => load(url)).then((value) => {
            if (!value) throw new Error('empty asset');
            state.set(url, 'loaded'); return value;
          }).catch((error) => {
            state.set(url, `failed: ${error?.message || error}`);
            try { onError?.(url, error); } catch {}
            /* (465 Codex 452~460 #16: a failed file asked again after a while -- before, once failed it stayed failed for the page's life) */
            setTimeout(() => { if (state.get(url)?.startsWith('failed')) byUrl.delete(url); }, retryMs)?.unref?.(); /* (unref: a node test not held open) */
            return null;
          }));
        }
        return byUrl.get(url);
      },
      status: () => Object.fromEntries(state),
      pending: (since = 0) => { let n = 0; for (const [u, v] of state) if (v === 'loading' && asked.get(u) > since) n += 1; return n; }, // (368: asked every frame under the loading cover -- no object made; 387 P2: since a mark(), only what was asked after it)
      mark: () => seq,
      // frees what was loaded (the caller says how); later `get`s load again
      clear(free) { for (const p of byUrl.values()) p.then((value) => { if (value) free?.(value); }); byUrl.clear(); state.clear(); asked.clear(); },
    };
  }

  // Idle / Walk / Run from how fast the character is drawn moving (for other people that is the follower's speed,
  // public/plaza/remote-motion.js). Two thresholds each way so a speed hovering at a boundary does not flicker.
  // Same bands as the procedural gait (plaza-scene `animate`): moving from 0.4, a run past 1.3x the walking speed.
  const GAIT = { walkOn: 0.4, walkOff: 0.25, runOn: 1.3, runOff: 1.15 };
  function nextGait(current, speed, walkSpeed) {
    const ratio = walkSpeed > 0 ? speed / walkSpeed : 0;
    if (current === 'run' && ratio >= GAIT.runOff) return 'run';
    if (ratio > GAIT.runOn) return 'run';
    if (current === 'idle' || !current) return speed > GAIT.walkOn ? 'walk' : 'idle';
    return speed < GAIT.walkOff ? 'idle' : 'walk';
  }

  // Plays a rigged model's clips through one AnimationMixer: the gait state picks the clip and changes cross-fade.
  // `names` maps states to clip names (more states -- wave, interact, emotes -- can be added and started with play());
  // a missing clip falls back run -> walk -> idle. `speeds` are the ground speeds the walk/run clips were made for, so
  // the stride matches the ground. THREE is passed in (the page's module, or `three` in tests).
  // v1.10.79 느리게 걷기 (assets 36 SlowWalk): with a `slow` clip and its speed, a walk well under the normal one plays it
  // (between the two speeds, a 10% band each way). `rates`: each loop's playback rate at the speed it was made for.
  function createAnimator(THREE, rootObject, clips, names = {}, { walkSpeed = 1, speeds = {}, rates = {}, fade = 0.25, armDrop = 0 } = {}) {
    const mixer = new THREE.AnimationMixer(rootObject);
    /* 370 A 팔 내리기: the new residents' 45° rest keeps their arms out -- after each pose, both upper arms lowered armDrop degrees about the
       model's front-back axis, less as the arm rises (full at the rest and below, none at level or above: a wave, a clap, a lift stay as made) */
    const arms = armDrop ? ['UpperArm.L', 'UpperArm.R'].map((n) => rootObject.getObjectByName(n.replace('.', '')) || rootObject.getObjectByName(n)).filter(Boolean).map((b) => ({ b, base: new THREE.Quaternion(), out: null })) : [];
    const qo = new THREE.Quaternion(); const qp = new THREE.Quaternion(); const qa = new THREE.Quaternion(); const va = new THREE.Vector3(); const vb = new THREE.Vector3(); const Z = new THREE.Vector3(0, 0, 1);
    const dropArms = () => {
      if (!arms.length) return; /* (#701 review: a frame the mixer left the bone alone -- a paused idle, a held last pose, a clip with no arm keys -- still holds
         last frame's drop: back to the pose as animated first, or it adds up frame on frame) */
      for (const a of arms) { if (a.out && a.b.quaternion.equals(a.out)) a.b.quaternion.copy(a.base); a.base.copy(a.b.quaternion); }
      rootObject.updateMatrixWorld(true); rootObject.getWorldQuaternion(qo).invert();
      for (const a of arms) {
        const b = a.b;
        const child = b.children.find((c) => c.isBone) || b.children[0]; if (!child) continue;
        va.setFromMatrixPosition(b.matrixWorld); vb.setFromMatrixPosition(child.matrixWorld); rootObject.worldToLocal(va); rootObject.worldToLocal(vb);
        const dir = vb.sub(va); const len = dir.length(); if (len < 1e-6) continue; const down = -dir.y / len; const f = Math.min(1, Math.max(0, down / Math.SQRT1_2)); if (f <= 0) continue;
        qa.setFromAxisAngle(Z, (va.x > 0 ? -1 : 1) * armDrop * f * Math.PI / 180); b.parent.getWorldQuaternion(qp); qp.premultiply(qo);
        b.quaternion.premultiply(qp.clone().invert().multiply(qa).multiply(qp)); b.updateMatrixWorld(true); (a.out ||= new THREE.Quaternion()).copy(b.quaternion);
      }
    };
    const byName = new Map((clips || []).map((clip) => [clip.name, clip]));
    const actions = {};
    for (const [state, clipName] of Object.entries(names)) { const clip = byName.get(clipName); if (clip) actions[state] = mixer.clipAction(clip); }
    const actionFor = (state) => actions[state] || (state === 'run' ? actions.walk || actions.idle : actions.idle) || null;
    const groundSpeed = { slow: speeds.slow || 1, walk: speeds.walk || walkSpeed, run: speeds.run || walkSpeed * 1.6 };
    const slowBelow = (groundSpeed.slow + groundSpeed.walk) / 2;
    let state = 'idle'; let current = actionFor('idle'); current?.play();
    let onceHeld = false;
    let once = null; // a one-off clip (play) holds until it has finished
    let held = null; // v1.10.42: a looping clip (loop) kept until release() -- fishing's wait and reel
    function fadeTo(action) {
      if (!action || action === current) return;
      action.reset(); action.setEffectiveWeight(1); action.play();
      if (current) action.crossFadeFrom(current, fade, false);
      current = action;
    }
    function cutOnce() { onceHeld = false; once = null; state = held || 'idle'; fadeTo(held ? actions[held] : actionFor('idle')); } // a one-off clip left for the loop or the gait, faded
    return {
      get state() { return state; },
      get clip() { return current?.getClip().name || null; },
      get rate() { return current ? current.timeScale : 0; }, // (1.10.328: the playing loop's rate -- tests)
      weights: () => Object.fromEntries(Object.entries(actions).map(([name, action]) => [name, action.isRunning() ? action.getEffectiveWeight() : 0])),
      update(dt, speed, { reduceIdle = false } = {}) {
        speed = Math.max(0, speed || 0);
        if (once && !onceHeld && !once.isRunning()) cutOnce();
        if (!once && !held) {
          let next = nextGait(state === 'slow' ? 'walk' : state, speed, walkSpeed);
          if (next === 'walk' && actions.slow && speeds.slow && speed < slowBelow * (state === 'slow' ? 1.1 : 0.9)) next = 'slow';
          if (next !== state) { state = next; fadeTo(actionFor(next)); }
          const moving = state === 'run' ? (actions.run ? 'run' : 'walk') : state === 'slow' ? 'slow' : 'walk'; /* (1.10.328 assets 123: by the state asked -- an 어르신's walk and run are one Walk action) */
          if (current) current.timeScale = state === 'idle' ? (reduceIdle ? 0 : 1) : (rates[moving] || 1) * Math.min(2, Math.max(0.5, speed / groundSpeed[moving]));
        }
        mixer.update(dt); dropArms();
      },
      // a named extra clip played once (e.g. 'wave'), then back to the gait; false when the model has no such clip
      // (reverse: from its end back to its start -- 문제 기록 6: standing up is sitting down backwards)
      play(name, { ms = null, hold = false, elapsed = 0, reverse = false } = {}) {
        const action = actions[name]; if (!action) return false; const d = action.getClip().duration;
        action.setLoop(THREE.LoopOnce, 1); action.clampWhenFinished = hold; action.timeScale = (ms ? d / (ms / 1000) : 1) * (reverse ? -1 : 1); onceHeld = hold;
        state = name; once = action; fadeTo(action); action.time = reverse ? Math.max(0, d - elapsed * -action.timeScale) : Math.min(d, elapsed * action.timeScale); return true;
      },
      seekOnce(elapsed) { if (once && onceHeld) { const time=Math.min(once.getClip().duration,Math.max(0,elapsed)*once.timeScale); mixer.update(Math.max(0,(time-once.time)/once.timeScale)); dropArms(); } },
      onceLeft() { return once && !onceHeld && once.isRunning() ? (once.timeScale < 0 ? once.time / -once.timeScale : (once.getClip().duration - once.time) / (once.timeScale || 1)) : 0; }, // v1.10.89: seconds left of a one-off clip
      cutOnce,
      finishOnce() { onceHeld = false; once?.stop(); once = null; state = ''; current = null; },
      loop(name, rate = 1) { const action = actions[name]; if (!action) return false; if (held === name) { action.timeScale = rate; return true; } action.setLoop(THREE.LoopRepeat, Infinity); action.timeScale = rate; held = name; if (!once) { state = name; fadeTo(action); } return true; }, // (자전거: the rate kept up to date while held)
      heldTime() { return held && actions[held] ? actions[held].time : 0; },
      get held() { return held; },
      release() { held = null; if (!once) { state = 'idle'; fadeTo(actionFor('idle')); } },
      dispose() { mixer.stopAllAction(); mixer.uncacheRoot(rootObject); },
    };
  }

  // Quality tiers are plaza-scene's adaptive quality: 2 high (pixel ratio up to 1.5, shadows), 1 medium (pixel ratio 1),
  // 0 low (no shadows). An LOD level's switch distance shrinks on lower tiers, so a slower PC uses the coarser model
  // nearer the camera; tier 2 keeps the distances as registered.
  const LOD_SCALE = [0.5, 0.75, 1];
  // v1.10.290 High/Low 바뀜 부드럽게 (notes docs/lod-smooth-20261109.md, 사용자 「이질감이 큰데」): every switch 1.5 times as far as
  // registered; one that casts shadows never nearer than the shadow's reach + 5 m (the sun's box is 30 about me -- its shadow
  // would go out there). 0 stays 0 (an LOD's own first level).
  const LOD_FAR = 1.5; const SHADOW_FLOOR = 35;
  const lodDistance = (base, tier, shadows = false) => (base > 0 ? Math.max(base * LOD_FAR * (LOD_SCALE[tier] ?? 1), shadows ? SHADOW_FLOOR : 0) : 0);
  // ... and the switch itself takes FADE_MS: both drawn, a 4x4 Bayer screen dither sharing the pixels (`bayer`, as the shader's)
  // -- `fadeStep` moves High's share toward the side wanted; turned back midway, it goes back from where it is
  const FADE_MS = 400; const BAYER4 = Object.freeze([0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]);
  const bayer = (x, y) => (BAYER4[(y & 3) * 4 + (x & 3)] + 0.5) / 16;
  const fadeStep = (share, high, ms) => Math.min(1, Math.max(0, share + ((high ? 1 : -1) * ms) / FADE_MS));
  // v1.10.290 6 (사용자 「풀이 멋대로 사라졌다 생겨」): the automatic 「섬 화질」 steps less often. It is fed one sample per 3 s
  // (`slow`: over half that time below 35 fps, `fast`: under a tenth). Down after GOV.DOWN_RUNS slow samples in a row (~9 s);
  // up after GOV.UP_AFTER s fast, never within GOV.NO_UP s of a step down; two steps within GOV.FLIP_WINDOW s hold it from stepping
  // up GOV.HOLD s (a slow screen still steps down). Times in seconds. `step` gives the new tier or null.
  const GOV = Object.freeze({ DOWN_RUNS: 3, UP_AFTER: 60, NO_UP: 120, FLIP_WINDOW: 300, HOLD: 600, UP_TRY: 13, UP_BLOCK: 1800 }); /* (1.10.352 187A: a step up heavy again within 10 s (+3 s quiet) -- down at once, that tier not tried for 30 min) */
  function qualityGovernor(tier = 2) {
    const g = { tier, slowRuns: 0, fastFor: 0, downAt: -Infinity, holdUntil: -Infinity, changes: [], upAt: -Infinity, upTier: null, blocked: {} };
    const change = (now, to) => {
      if (to > g.tier) { g.upAt = now; g.upTier = to; } else g.upTier = null;
      g.tier = to; g.slowRuns = 0; g.fastFor = 0; g.changes = g.changes.filter((t) => now - t < GOV.HOLD).concat(now);
      if (g.changes.filter((t) => now - t < GOV.FLIP_WINDOW).length >= 2) g.holdUntil = now + GOV.HOLD;
      return to;
    };
    g.reset = () => { g.slowRuns = 0; g.fastFor = 0; };
    g.step = (now, { slow, fast, secs = 3 }) => {
      if (slow && g.tier > 0 && g.upTier === g.tier && now - g.upAt <= GOV.UP_TRY) { g.blocked[g.tier] = now + GOV.UP_BLOCK; g.downAt = now; g.fastFor = 0; return change(now, g.tier - 1); } /* (1.10.352 187A: the step up failed) */
      if (slow && g.tier > 0) { g.fastFor = 0; g.slowRuns += 1; if (g.slowRuns < GOV.DOWN_RUNS) return null; g.downAt = now; return change(now, g.tier - 1); } /* (Codex 281~290 #4: held too -- a slow screen still steps down) */
      if (now < g.holdUntil) { g.reset(); return null; }
      if (fast && g.tier < 2) { g.slowRuns = 0; g.fastFor += secs; return g.fastFor >= GOV.UP_AFTER && now - g.downAt >= GOV.NO_UP && !(g.blocked[g.tier + 1] > now) ? change(now, g.tier + 1) : null; }
      g.reset(); return null;
    };
    return g;
  }

  // v1.10.32 캐릭터 조합 맞춤: what each worn part must give way to, worked out from the parts themselves in the common
  // rig's rest space (y up, the front -z, metres; every part file shares it) -- so a new skin needs no hand-placed
  // numbers, only its slot (and a hat its brim line). `parts`: [{ id, fit: { slot, cover, hideWith }, pos: [x,y,z,...]
  // (the High file's vertices) }] -> { [id]: { ops: [...], hide: [material names] } }. The ops, applied by applyFit:
  //  - cover   a hat's crown hides the hair faces above its brim line (a bun, curls or spikes never poke through);
  //  - shift   a necklace's pendant comes forward over whatever the clothes have on the chest (a bib, a plate, a tie);
  //            a cape hangs behind the clothes' back, band by band from the shoulders down (a hood, a skirt, a coat
  //            push it out, and lower bands never come in again: it drapes);
  //  - slab    a tail's faces caught inside the cape's cloth come out behind it (no flicker of two surfaces in one place);
  //  - hide    a part's own built-in piece gives way to a worn one (the 왕실 망토 outfit's cape when a cape is worn).
  // Faces and vertices only move or go (per character combination; the files stay as they are).
  // v1.10.46 TAIL_TUCK: seated, what is behind z0 comes in to `k` of its depth and up by `lift` of it -- the longest tail
  // (0.92 behind the hips seated) ends 0.38 behind, short of a bench's back (0.40 behind a seated character's hips)
  const TAIL_TUCK = { kind: 'tuck', z0: 0.15, k: 0.3, lift: 0.7 };
  // v1.10.202 79 소품 맞춤: refitted pendants hang 0.14~0.17 in front (no longer 0.2+), so the push-out starts at -0.13
  const RING = 24; const sectorOf = (dx, dz) => ((Math.round(((Math.atan2(dx, dz) + Math.PI) / (2 * Math.PI)) * RING) % RING) + RING) % RING; /* (294: the angle round the head, in RING sectors) */
  const FIT = { band: 0.06, gap: 0.015, chest: { x: 0.16, y0: 0.86, y1: 1.06 }, pendantZ: -0.13, capeZ: 0.15, back: 0.36, tailX: 0.45 };
  function fitWardrobe(parts) {
    const out = Object.fromEntries(parts.map((p) => [p.id, { ops: [], hide: [] }]));
    const of = (slots) => parts.filter((p) => slots.includes(p.fit?.slot));
    const each = (list, fn) => { for (const p of list) for (let i = 0; i < p.pos.length; i += 3) fn(p.pos[i], p.pos[i + 1], p.pos[i + 2]); };
    const slots = new Set(parts.map((p) => p.fit?.slot));
    for (const p of parts) for (const [slot, mats] of Object.entries(p.fit?.hideWith || {})) if (slots.has(slot)) out[p.id].hide.push(...mats);
    // v1.10.40 모자 쓰는 깊이 (사용자 2026-10-07: 「모자는 쓰는 것」): a hat with `sink` comes down that far onto the head,
    // `widen` times wider round its own axis so the head stays inside its crown; the hair's cover line comes down with it
    for (const hat of of(['hat'])) if (hat.fit.sink || hat.fit.widen) out[hat.id].ops.push({ kind: 'seat', drop: hat.fit.sink || 0, widen: hat.fit.widen || 1 });
    const cover = Math.min(...of(['hat']).map((p) => (p.fit?.cover ?? Infinity) - (p.fit?.sink || 0)));
    // v1.10.294 (문제 기록 「건」, vampire_sweep x coral_tiara): round the head, the cut comes no lower than the hat itself there --
    // `ring` the seated hat's lowest point in each of RING sectors round the hair's axis (none: no hat there, nothing cut);
    // the brim line stays the least (a hat sitting high, a tiara, never leaves a skin band; its back, no gap)
    if (Number.isFinite(cover)) for (const p of of(['hair'])) {
      const hats = of(['hat']); const seated = hats.flatMap((h) => Array.from(applyFit(h.pos, null, out[h.id].ops).pos || h.pos));
      let cx = 0; let cz = 0; const n = p.pos.length / 3; for (let i = 0; i < p.pos.length; i += 3) { cx += p.pos[i]; cz += p.pos[i + 2]; } cx /= n || 1; cz /= n || 1;
      /* (the hat over the hair: only its points within the hair's own reach there + 3 cm -- a wide brim's flare past it is not where it rests) */
      const reach = new Array(RING).fill(0); for (let i = 0; i < p.pos.length; i += 3) if (p.pos[i + 1] > cover - 0.1) { const s = sectorOf(p.pos[i] - cx, p.pos[i + 2] - cz); reach[s] = Math.max(reach[s], Math.hypot(p.pos[i] - cx, p.pos[i + 2] - cz)); }
      const ring = new Array(RING).fill(null); for (let i = 0; i < seated.length; i += 3) { const dx = seated[i] - cx; const dz = seated[i + 2] - cz; const s = sectorOf(dx, dz); if (Math.hypot(dx, dz) > reach[s] + 0.03) continue; ring[s] = ring[s] == null ? seated[i + 1] : Math.min(ring[s], seated[i + 1]); }
      out[p.id].ops.push({ kind: 'cover', above: cover, ring: ring.map((y) => (y == null ? null : +Math.max(cover, y).toFixed(4))), cx: +cx.toFixed(4), cz: +cz.toFixed(4) });
    }
    const clothes = of(['outfit', 'top', 'bottom']);
    for (const neck of of(['necklace'])) {
      let front = Infinity; let back = -Infinity;
      each(clothes.filter((p) => p.fit.slot !== 'bottom'), (x, y, z) => { if (Math.abs(x) < FIT.chest.x && y > FIT.chest.y0 && y < FIT.chest.y1) front = Math.min(front, z); });
      each([neck], (x, y, z) => { if (z < FIT.pendantZ && y < FIT.chest.y1) back = Math.max(back, z); });
      const dz = front - FIT.gap - back;
      if (Number.isFinite(dz) && dz < 0) out[neck.id].ops.push({ kind: 'shift', zMax: FIT.pendantZ, yMax: FIT.chest.y1, curve: [[0, dz]] });
    }
    const bandOf = (y) => Math.round(y / FIT.band);
    for (const cape of of(['cape'])) {
      const back = new Map(); const inner = new Map();
      each(clothes, (x, y, z) => { if (Math.abs(x) < FIT.back) { const b = bandOf(y); back.set(b, Math.max(back.get(b) ?? -Infinity, z)); } });
      each([cape], (x, y, z) => { if (z > FIT.capeZ) { const b = bandOf(y); inner.set(b, Math.min(inner.get(b) ?? Infinity, z)); } });
      const bands = [...inner.keys()].sort((a, b) => b - a); // from the shoulders down
      let need = 0; const curve = [];
      for (const b of bands) { if (back.has(b)) need = Math.max(need, back.get(b) + FIT.gap - inner.get(b)); curve.push([b * FIT.band, need]); }
      if (curve.some(([, dz]) => dz > 0)) out[cape.id].ops.push({ kind: 'shift', zMin: FIT.capeZ, curve });
      // the cape's cloth where it now hangs, for the tail
      const shifted = { pos: applyFit(cape.pos, null, out[cape.id].ops).pos || cape.pos };
      const lo = new Map(); const hi = new Map();
      each([shifted], (x, y, z) => { if (z > FIT.capeZ && Math.abs(x) < FIT.tailX) { const b = bandOf(y); lo.set(b, Math.min(lo.get(b) ?? Infinity, z)); hi.set(b, Math.max(hi.get(b) ?? -Infinity, z)); } });
      const slab = [...lo.keys()].map((b) => [b * FIT.band, lo.get(b) - 0.01, hi.get(b) + FIT.gap]);
      for (const tail of of(['tail'])) out[tail.id].ops.push({ kind: 'slab', xAbs: FIT.tailX, bands: slab });
    }
    return out;
  }
  // 564 새 몸 꾸밈 (assets 232): the same for the new body (226 · 228: front +z, 2.1 m) -- its necklaces, capes and hats are made on
  // its own shirt, so over an outfit each goes out by as much as the outfit stands out of that shirt there: `drape`, a height
  // map (2 cm cells) of the outfit's front and back less the body's, spread two cells and smoothed (meshes: [{ pos, index }]
  // in the rest space). Built-in pieces give way as above (hideWith: an outfit's shoes, its cape).
  const TAIL_TUCK226 = { kind: 'tuck', z0: -0.15, k: 0.3, lift: 0.7, back: true };
  // seated on the new body (assets 232 seat-fold.md): every seat is set for a body whose underside is 0.26 above its root (SitIdle, the old
  // one's); the new man's is 0.34 and the woman's 0.28 -- lowered by the rest. What hangs under the seat's top then (a cape, a ribbon's ends)
  // is laid back on it: the top in the rest space is as much higher as the hips go down to sit (0.81 -> 0.486)
  const SEAT_UNDER = 0.26; const SEAT_DROP226 = { male: 0.08, female: 0.02 };
  const FOLD226 = Object.fromEntries(Object.entries(SEAT_DROP226).map(([k, drop]) => [k, { kind: 'fold', y: SEAT_UNDER + drop + 0.324 + 0.02 }]));
  /* a cape's lower half in close to the back, so it hangs inside a bench's or a chair's back, not 10 cm out through it */
  const PRESS226 = { kind: 'press', z0: -0.21, k: 0.25, top: 1.1, low: 0.9 };
  const sitOps = (slot, body, material = '') => (!body ? (slot === 'tail' ? [TAIL_TUCK] : null) : slot === 'tail' ? [TAIL_TUCK226, FOLD226[body]] : slot === 'cape' || /^cape_/.test(material) ? [FOLD226[body], PRESS226] : null);
  const GRID226 = { step: 0.02, x0: -0.42, y0: 0.36, nx: 43, ny: 64, soft: 0.05 };
  function depthMap(meshes, sign) { // the outermost z (along `sign`) in each cell; NaN where nothing is
    const { step, x0, y0, nx, ny } = GRID226; const out = new Float32Array(nx * ny).fill(NaN); const fine = step * 0.9;
    for (const { pos, index } of meshes) for (let t = 0, end = index ? index.length : pos.length / 3; t < end; t += 3) {
      const a = (index ? index[t] : t) * 3; const b = (index ? index[t + 1] : t + 1) * 3; const c = (index ? index[t + 2] : t + 2) * 3;
      const ax = pos[a]; const ay = pos[a + 1]; const az = pos[a + 2]; const ux = pos[b] - ax; const uy = pos[b + 1] - ay; const uz = pos[b + 2] - az; const vx = pos[c] - ax; const vy = pos[c + 1] - ay; const vz = pos[c + 2] - az;
      if (ay + Math.max(0, uy, vy) < y0) continue;
      const n = Math.max(1, Math.ceil(Math.sqrt(Math.max(ux * ux + uy * uy, vx * vx + vy * vy, (ux - vx) ** 2 + (uy - vy) ** 2)) / fine));
      for (let i = 0; i <= n; i += 1) for (let h = 0; h <= n - i; h += 1) {
        const u = i / n; const v = h / n; const gx = Math.round((ax + ux * u + vx * v - x0) / step); const gy = Math.round((ay + uy * u + vy * v - y0) / step); if (gx < 0 || gy < 0 || gx >= nx || gy >= ny) continue;
        const z = (az + uz * u + vz * v) * sign; const k = gy * nx + gx; if (!(out[k] >= z)) out[k] = z;
      }
    }
    return out;
  }
  function spread(g, most) { // each cell the most (or the mean) of itself and its eight neighbours that have something
    const { nx, ny } = GRID226; const next = new Float32Array(g.length).fill(NaN);
    for (let y = 0; y < ny; y += 1) for (let x = 0; x < nx; x += 1) {
      let sum = 0; let n = 0; let top = 0;
      for (let Y = Math.max(0, y - 1); Y <= Math.min(ny - 1, y + 1); Y += 1) for (let X = Math.max(0, x - 1); X <= Math.min(nx - 1, x + 1); X += 1) { const z = g[Y * nx + X]; if (z >= 0) { sum += z; n += 1; if (z > top) top = z; } }
      if (n) next[y * nx + x] = most ? top : sum / n;
    }
    return next;
  }
  const drapeBody = (body) => ({ front: depthMap(body, 1), back: depthMap(body, -1) }); // (the body's own, once)
  function drapeOver(under, clothes) { // -> { front, back, hang }: how far out the clothes stand of the body's own (drapeBody), metres
    const side = (own, sign) => {
      const g = depthMap(clothes, sign); for (let k = 0; k < g.length; k += 1) g[k] = g[k] >= own[k] ? g[k] - own[k] : g[k] < own[k] ? 0 : NaN;
      const s = spread(spread(spread(spread(g, true), true), false), false); for (let k = 0; k < s.length; k += 1) if (!(s[k] > 0)) s[k] = 0; return s;
    };
    const front = side(under.front, 1); const back = side(under.back, -1);
    // a cape's cloth hangs: each height goes out whole (the most across the middle of the back), never comes in again below, and
    // comes out to its furthest straight from the shoulders (no step where a skirt or a coat's tail begins)
    const { nx, ny, step, x0, y0 } = GRID226; const hang = new Float32Array(back.length); const need = new Float32Array(ny); const top = (1.34 - y0) / step; let out = 0;
    for (let y = ny - 1; y >= 0; y -= 1) { for (let x = 0; x < nx; x += 1) if (Math.abs(x0 + x * step) < 0.15) out = Math.max(out, back[y * nx + x]); need[y] = out; }
    for (let y = 0; y < ny; y += 1) { let h = need[y]; for (let low = 0; low < y && y < top; low += 1) h = Math.max(h, need[low] * (top - y) / (top - low)); hang.fill(h, y * nx, (y + 1) * nx); }
    return { front, back, hang };
  }
  let drapes = 0; // (a field's name in the fitted geometry's key -- not its 5,500 numbers)
  function fitWardrobe226(parts, drapeOf) { // drapeOf(hidden materials): the outfit's field over this body (drapeOver), kept by the caller
    const slots = new Set(parts.map((p) => p.fit?.slot)); const out = Object.fromEntries(parts.map((p) => [p.id, { ops: [], hide: Object.entries(p.fit?.hideWith || {}).flatMap(([slot, mats]) => (slots.has(slot) ? mats : [])) }]));
    const outfit = parts.find((p) => p.fit?.slot === 'outfit'); const over = parts.filter((p) => ['necklace', 'cape'].includes(p.fit?.slot)); if (!outfit || !over.length) return out;
    const field = drapeOf(out[outfit.id].hide); if (!field.toJSON) { const key = `drape${drapes += 1}`; field.toJSON = () => key; }
    for (const p of over) out[p.id].ops.push({ kind: 'drape', field, back: p.fit.slot === 'cape' ? 'hang' : 'back' });
    return out;
  }
  // The ops on one geometry: rest-space positions (flat array) and its triangle list (null: unindexed) ->
  // { pos: new positions or null (unchanged), index: new triangle list or null (unchanged) }
  function applyFit(pos, index, ops) {
    let P = null; let I = null;
    const curveAt = (curve, y) => {
      if (curve.length === 1) return curve[0][1];
      for (let k = 0; k < curve.length - 1; k += 1) { const [y0, a] = curve[k]; const [y1, b] = curve[k + 1]; if (y <= y0 && y >= y1) return a + ((y0 - y) / (y0 - y1 || 1)) * (b - a); }
      return y > curve[0][0] ? curve[0][1] : curve[curve.length - 1][1];
    };
    for (const op of ops) {
      if (op.kind === 'cover') {
        const src = I || index || Array.from({ length: pos.length / 3 }, (_, i) => i);
        const keep = []; const Q = P || pos;
        for (let t = 0; t < src.length; t += 3) {
          const [a, b, c] = [src[t] * 3, src[t + 1] * 3, src[t + 2] * 3]; const cy = (Q[a + 1] + Q[b + 1] + Q[c + 1]) / 3;
          const line = op.ring ? op.ring[sectorOf((Q[a] + Q[b] + Q[c]) / 3 - op.cx, (Q[a + 2] + Q[b + 2] + Q[c + 2]) / 3 - op.cz)] ?? Infinity : op.above; /* (294: the hat's own edge at this angle) */
          if (cy <= line) keep.push(src[t], src[t + 1], src[t + 2]);
        }
        if (keep.length !== src.length) I = keep;
      } else if (op.kind === 'shift') {
        P ||= Float32Array.from(pos);
        for (let i = 0; i < P.length; i += 3) {
          const y = P[i + 1]; const z = P[i + 2];
          if ((op.zMin !== undefined && z <= op.zMin) || (op.zMax !== undefined && z >= op.zMax) || (op.yMax !== undefined && y >= op.yMax)) continue;
          P[i + 2] = z + curveAt(op.curve, y);
        }
      } else if (op.kind === 'seat') {
        P ||= Float32Array.from(pos);
        for (let i = 0; i < P.length; i += 3) { P[i] *= op.widen; P[i + 1] -= op.drop; P[i + 2] *= op.widen; }
      } else if (op.kind === 'tuck') { // v1.10.46: a tail swept up close to the back (z0 back), for sitting against a bench
        P ||= Float32Array.from(pos);
        const s = op.back ? -1 : 1; /* (564: the new body's back is -z) */
        for (let i = 0; i < P.length; i += 3) { const d = (P[i + 2] - op.z0) * s; if (d <= 0) continue; P[i + 1] += d * op.lift; P[i + 2] = op.z0 + d * op.k * s; }
      } else if (op.kind === 'fold') { // (seated: the hem over the seat's top laid back along it)
        P ||= Float32Array.from(pos);
        for (let i = 0; i < P.length; i += 3) { const d = op.y - P[i + 1]; if (d <= 0) continue; P[i + 1] = op.y + d * 0.03; P[i + 2] -= d * 0.35; }
      } else if (op.kind === 'press') {
        P ||= Float32Array.from(pos);
        for (let i = 0; i < P.length; i += 3) { const d = op.z0 - P[i + 2]; const w = Math.min(1, Math.max(0, (op.top - pos[i + 1]) / (op.top - op.low))); if (d > 0 && w > 0) P[i + 2] = op.z0 - d * (1 - w * (1 - op.k)); }
      } else if (op.kind === 'drape') {
        P ||= Float32Array.from(pos); const { step, x0, y0, nx, ny, soft } = GRID226; const { front } = op.field; const back = op.field[op.back];
        for (let i = 0; i < P.length; i += 3) {
          const gx = Math.min(nx - 1.001, Math.max(0, (P[i] - x0) / step)); const gy = Math.min(ny - 1.001, Math.max(0, (P[i + 1] - y0) / step)); const X = Math.floor(gx); const Y = Math.floor(gy); const u = gx - X; const v = gy - Y;
          const z = P[i + 2]; const g = z >= 0 ? front : back; const k = Y * nx + X; const d = (g[k] * (1 - u) + g[k + 1] * u) * (1 - v) + (g[k + nx] * (1 - u) + g[k + nx + 1] * u) * v;
          P[i + 2] += Math.sign(z) * d * Math.min(1, Math.abs(z) / soft);
        }
      } else if (op.kind === 'slab') {
        P ||= Float32Array.from(pos);
        for (let i = 0; i < P.length; i += 3) {
          if (Math.abs(P[i]) > op.xAbs) continue;
          const band = op.bands.find(([y]) => Math.abs(y - P[i + 1]) <= FIT.band / 2); if (!band) continue;
          if (P[i + 2] >= band[1] && P[i + 2] < band[2]) P[i + 2] = band[2];
        }
      }
    }
    return { pos: P, index: I };
  }

  // v1.10.32 겨울 지붕 눈: a roof read from its own faces (the triangles of its roof materials, the model's space) --
  // the height over a grid (straight down onto the faces), its kind (flat; gable, and which way the ridge runs; or
  // round: hipped, pyramid, cone) and the height anywhere on it (bilinear, gaps filled from the nearest cell).
  function roofShape(tris, n = 24) {
    let x0 = Infinity; let x1 = -Infinity; let z0 = Infinity; let z1 = -Infinity;
    for (let i = 0; i < tris.length; i += 3) { x0 = Math.min(x0, tris[i]); x1 = Math.max(x1, tris[i]); z0 = Math.min(z0, tris[i + 2]); z1 = Math.max(z1, tris[i + 2]); }
    const dx = (x1 - x0) / (n - 1); const dz = (z1 - z0) / (n - 1);
    const H = new Float64Array(n * n).fill(NaN);
    for (let t = 0; t < tris.length; t += 9) {
      const ax = tris[t]; const ay = tris[t + 1]; const az = tris[t + 2]; const bx = tris[t + 3]; const by = tris[t + 4]; const bz = tris[t + 5]; const cx = tris[t + 6]; const cy = tris[t + 7]; const cz = tris[t + 8];
      const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz); if (Math.abs(d) < 1e-12) continue;
      const i0 = Math.max(0, Math.floor((Math.min(ax, bx, cx) - x0) / dx)); const i1 = Math.min(n - 1, Math.ceil((Math.max(ax, bx, cx) - x0) / dx));
      const j0 = Math.max(0, Math.floor((Math.min(az, bz, cz) - z0) / dz)); const j1 = Math.min(n - 1, Math.ceil((Math.max(az, bz, cz) - z0) / dz));
      for (let j = j0; j <= j1; j += 1) for (let i = i0; i <= i1; i += 1) {
        const x = x0 + i * dx; const z = z0 + j * dz;
        const l1 = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d; const l2 = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d; const l3 = 1 - l1 - l2;
        if (l1 < -1e-6 || l2 < -1e-6 || l3 < -1e-6) continue;
        const y = l1 * ay + l2 * by + l3 * cy; const k = j * n + i; if (!(H[k] >= y)) H[k] = y;
      }
    }
    for (let pass = 0; pass < n && H.some(Number.isNaN); pass += 1) { // gaps (slats, trims): the nearest filled cell
      const prev = H.slice();
      for (let j = 0; j < n; j += 1) for (let i = 0; i < n; i += 1) {
        if (!Number.isNaN(prev[j * n + i])) continue;
        for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const v = prev[(j + b) * n + i + a]; if (i + a >= 0 && i + a < n && j + b >= 0 && j + b < n && !Number.isNaN(v)) { H[j * n + i] = v; break; } }
      }
    }
    let lo = Infinity; let hi = -Infinity; let gx = 0; let gz = 0;
    for (let j = 0; j < n; j += 1) for (let i = 0; i < n; i += 1) {
      const v = H[j * n + i]; lo = Math.min(lo, v); hi = Math.max(hi, v);
      if (i + 1 < n) gx += Math.abs(H[j * n + i + 1] - v) / dx; if (j + 1 < n) gz += Math.abs(H[(j + 1) * n + i] - v) / dz;
    }
    const kind = hi - lo < 0.25 ? 'flat' : Math.max(gx, gz) > 2.5 * Math.min(gx, gz) ? 'gable' : 'round';
    const height = (x, z) => {
      const fi = Math.min(n - 1.001, Math.max(0, (x - x0) / dx)); const fj = Math.min(n - 1.001, Math.max(0, (z - z0) / dz));
      const i = Math.floor(fi); const j = Math.floor(fj); const u = fi - i; const w = fj - j; const at = (a, b) => H[(j + b) * n + i + a];
      return (at(0, 0) * (1 - u) + at(1, 0) * u) * (1 - w) + (at(0, 1) * (1 - u) + at(1, 1) * u) * w;
    };
    return { kind, ridge: kind === 'gable' ? (gx > gz ? 'z' : 'x') : null, box: [x0, z0, x1, z1], low: lo, high: hi, height };
  }
  // A snowcap (a made cap: flat, gable with its ridge along z, or round) laid over a roof: subdivided so it can follow
  // the roof's faces, stretched to the roof's extent (a little inside its edges, turned with a gable's ridge), each
  // point set on the roof at its own thickness over the cap's underside. pos/index: the cap's (flat arrays) -> new ones.
  function drapeSnow(pos, index, roof, { inset = 0.96, lift = 0.03, subdivide = 2 } = {}) {
    let P = Array.from(pos); let I = index ? Array.from(index) : P.map((_, i) => i).filter((i) => i < P.length / 3);
    for (let s = 0; s < subdivide; s += 1) { // each triangle into four (shared midpoints)
      const mid = new Map(); const next = [];
      const m = (a, b) => { const k = a < b ? `${a},${b}` : `${b},${a}`; if (!mid.has(k)) { mid.set(k, P.length / 3); P.push((P[a * 3] + P[b * 3]) / 2, (P[a * 3 + 1] + P[b * 3 + 1]) / 2, (P[a * 3 + 2] + P[b * 3 + 2]) / 2); } return mid.get(k); };
      for (let t = 0; t < I.length; t += 3) { const [a, b, c] = [I[t], I[t + 1], I[t + 2]]; const ab = m(a, b); const bc = m(b, c); const ca = m(c, a); next.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca); }
      I = next;
    }
    let sx0 = Infinity; let sx1 = -Infinity; let sz0 = Infinity; let sz1 = -Infinity;
    for (let i = 0; i < P.length; i += 3) { sx0 = Math.min(sx0, P[i]); sx1 = Math.max(sx1, P[i]); sz0 = Math.min(sz0, P[i + 2]); sz1 = Math.max(sz1, P[i + 2]); }
    // the cap's underside: the lowest point near each place (a coarse grid of its own vertices)
    const g = 12; const under = new Float64Array(g * g).fill(Infinity);
    const cell = (x, z) => Math.min(g - 1, Math.floor(((x - sx0) / (sx1 - sx0 || 1)) * g)) + Math.min(g - 1, Math.floor(((z - sz0) / (sz1 - sz0 || 1)) * g)) * g;
    for (let i = 0; i < P.length; i += 3) { const k = cell(P[i], P[i + 2]); under[k] = Math.min(under[k], P[i + 1]); }
    const [x0, z0, x1, z1] = roof.box; const cx = (x0 + x1) / 2; const cz = (z0 + z1) / 2; const hx = ((x1 - x0) / 2) * inset; const hz = ((z1 - z0) / 2) * inset;
    const out = new Float32Array(P.length);
    for (let i = 0; i < P.length; i += 3) {
      const u = ((P[i] - sx0) / (sx1 - sx0 || 1)) * 2 - 1; const w = ((P[i + 2] - sz0) / (sz1 - sz0 || 1)) * 2 - 1;
      const [ru, rw] = roof.ridge === 'x' ? [w, u] : [u, w]; // the cap's slope runs across x; a ridge along x turns it
      const X = cx + ru * hx; const Z = cz + rw * hz;
      const t = Math.max(0, P[i + 1] - under[cell(P[i], P[i + 2])]);
      out[i] = X; out[i + 1] = roof.height(X, Z) + lift + t; out[i + 2] = Z;
    }
    return { pos: out, index: I };
  }

  // What the scene calls. With nothing registered (the default) every call is a no-op and the loader module is never
  // fetched; otherwise the loader is imported once and the calls made meanwhile are replayed on it. A loader that
  // cannot load leaves every target procedural.
  function createLazyAssets({ registry, off = [], importLoader, options = {}, onError = (what, error) => console.warn('3D 에셋을 쓰지 않습니다:', what, error) }) {
    const ids = enabledIds(registry, off);
    let day = options.day ?? null; let dayWhite = false; // the season day (island-terrain seasonDay); 1.10.329 its 화이트 크리스마스
    let impl = null; let failed = false; let disposed = false; const queue = [];
    const call = (name, args) => { if (disposed || failed) return; if (impl) impl[name](...args); else if (ids.length) queue.push([name, args]); };
    if (ids.length) {
      Promise.resolve().then(importLoader).then((mod) => {
        if (disposed) return;
        impl = mod.createIslandAssets({ ...options, day, registry, off, onError }); if (dayWhite) impl.setDay(day, true);
        for (const [name, args] of queue.splice(0)) impl[name](...args);
      }).catch((error) => { failed = true; queue.length = 0; onError('loader', error); });
    }
    return {
      // a structure: `holder` keeps position, collision and interaction; `procedural` is hidden only once the model is in
      attach: (targetIds, holder, procedural, onSwap, opts) => call('attach', [targetIds, holder, procedural, onSwap, opts]), /* (450: opts.paint) */
      attachHome: (holder, procedural, spec, onSwap) => call('attachHome', [holder, procedural, spec, onSwap]), /* (452: a house of parts) */
      detach: (holder) => call('detach', [holder]), /* (Codex 251-260 #4: the attached thing let go of -- out of the loader's records and LODs) */
      // a character (plaza-scene makeCharacter): the model goes under c.root, the procedural body is hidden
      dress: (targetIds, character) => call('dress', [targetIds, character]),
      // v1.10.30: a common-rig character put together from wardrobe parts (island-assets wardrobeOf)
      wear: (character, plan) => call('wear', [character, plan]),
      face: (character, want) => call('face', [character, want]),
      props: (character, on) => call('props', [character, on]),
      xmasDress: (character, on) => (impl?.xmasDress && !disposed ? impl.xmasDress(character, on) : false), /* (1.10.336 주민 크리스마스 차림: true when its look has pieces) */
      hat: (character, off) => { character.hatHidden = Boolean(off); call('hat', [character, off]); }, /* (v1.10.285: put away in a taxi -- remembered before the loader is in) */ /* (v1.10.264: an islander's things in hand away during a gesture) */ /* (v1.10.263 감정 표현: the expression's eyes and mouth over the character's own; null its own back) */
      // v1.10.17 nature and props placed many times: does any of `targetIds` have a model to load? (synchronous, so the
      // scene can keep those copies apart from the rest when it bakes), then hand over the placed copies square by
      // square (see asset-loader.js `batch`)
      wants: (targetIds) => Boolean([null, ...SEASONS].some((s) => pick(registry, targetIds, off, s))),
      batch: (targetIds, cells) => call('batch', [targetIds, cells]),
      shownOf: (id) => (impl?.shownOf ? impl.shownOf(id) : null), // (v1.10.283 Codex #12: a target's model in yet -- null till the loader is)
      seeHolders: () => (impl?.seeHolders && !disposed ? impl.seeHolders() : []), /* (1.10.398 결정 55: the buildings seen through -- none till the loader is) */
      // v1.10.31: a square of a batch drawn again after a copy changed; a batch taken away; a model held for a moment
      refill: (cell) => call('refill', [cell]),
      unbatch: (cells) => call('unbatch', [cells]),
      hold: (character, targetIds, ms, options) => call('hold', [character, targetIds, ms, options]),
      // B 47 반려동물: a small animal's model and clips into the scene's holder (asset-loader `creature`)
      creature: (targetIds, holder) => call('creature', [targetIds, holder]),
      setSwapMaterials: (map) => call('setSwapMaterials', [map]), /* (1.10.377: the scene's materials for an entry's `swap` -- the spring cave's water) */
      // v1.10.32 운반: a kept thing let go, or handed to another character's hand (a lost thing given back)
      letGo: (character, key) => call('letGo', [character, key]),
      handOver: (from, to, key) => call('handOver', [from, to, key]),
      reseat: (character, key, spot) => call('reseat', [character, key, spot]), // (v1.10.257: a held thing to the other hand)
      // each frame: where the player is (near squares show models, far ones their procedural copies)
      update: (x, z) => { if (impl) impl.update(x, z); },
      // v1.10.27: a new day (00:00 KST): every season moves one zone clockwise
      setDay: (next, white = false) => { day = next; dayWhite = Boolean(white); if (impl) impl.setDay(next, dayWhite); }, /* (1.10.329 화이트 크리스마스: every zone's winter look) */
      // v1.10.36 10월 할로윈: night (the windows' glass glows); replayed when the loader comes
      setNight: (on) => call('setNight', [on]),
      setQuality: (tier) => call('setQuality', [tier]),
      setFade: (on, slow = 1) => call('setFade', [on, slow]), /* (v1.10.290: the High/Low cross-fade -- off in the tests' drawing, on for a check) */
      // v1.10.29: a model playing its clip once (a whale breaching), the seasonal falling flakes, and their per-frame step
      once: (targetIds, where, options) => call('once', [targetIds, where, options]),
      ambient: (parent) => call('ambient', [parent]),
      tick: (dt, x, z, reduceMotion = false) => { if (impl) impl.tick(dt, x, z, reduceMotion); },
      release: (character) => { if (impl) impl.release(character); },
      wearLodCounts: () => impl?.wearLodCounts?.() || null, // (v1.10.213: the characters with a Low file -- High near, Low farther)
      dispose() { disposed = true; queue.length = 0; impl?.dispose(); },
      debug: () => ({ registered: ids, loader: impl ? 'ready' : failed ? 'failed' : ids.length ? 'loading' : 'none', day, ...(impl?.debug() || {}) }),
    };
  }

  // A dyed strand shows the same colour on its inner faces; source materials remain shared and unchanged.
  function tintMaterial(THREE, source, color) {
    const material = source.clone();
    if (color) { material.color.set(color); if (source.name === 'hair') material.side = THREE.DoubleSide; }
    return material;
  }
  // Rigid animated props are sampled once per LOD, then drawn as instances without a mixer per prop.
  function sampleRigidPoses(THREE, holder, sources, count = 32) {
    const parts = []; const inverse = new THREE.Matrix4();
    sources.forEach((source, level) => {
      const clip = source.animations?.[0]; const mixer = clip ? new THREE.AnimationMixer(source) : null;
      mixer?.clipAction(clip).play();
      const meshes = []; source.traverse((o) => { if (o.isMesh) meshes.push(o); });
      const sampled = meshes.map((mesh) => ({ mesh, level, poses: [] }));
      for (let k = 0; k < count; k += 1) {
        mixer?.setTime(clip ? k / count * clip.duration : 0); holder.updateMatrixWorld(true); inverse.copy(holder.matrixWorld).invert();
        sampled.forEach((part) => part.poses.push(inverse.clone().multiply(part.mesh.matrixWorld)));
      }
      mixer?.stopAllAction(); mixer?.uncacheRoot(source); parts.push(...sampled);
    });
    return parts;
  }

  return { tintMaterial, sampleRigidPoses, SEASONS, NEUTRAL_LOOK, entryOf, pick, enabledIds, createLoadCache, GAIT, nextGait, createAnimator, LOD_SCALE, LOD_FAR, SHADOW_FLOOR, lodDistance, FADE_MS, BAYER4, bayer, fadeStep, GOV, qualityGovernor, HIGH_BAND, highState, FIT, TAIL_TUCK, fitWardrobe, SEAT_DROP226, SEAT_UNDER, sitOps, drapeBody, drapeOver, fitWardrobe226, applyFit, roofShape, drapeSnow, createLazyAssets };
});
