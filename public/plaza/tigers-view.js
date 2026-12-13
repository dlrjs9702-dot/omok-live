import * as THREE from '/vendor/three/three.module.js';

// 1.10.376 N2a-2 별마루섬 호랑이 (notes island-expansion 「별마루섬 호랑이」; assets 152e; lib/island-tigers.js moves them on the server): the two
// tigers as every screen sees them -- 우레 and 안개 at 1.6x (assets.creature: their own rig and ten clips), loaded only once I come near
// 별마루섬 (their pictures with them), each pose eased toward the server's and its clip played at its pace (a run's no-slide speed), a
// pounce's leap drawn from the same curve the server moves it by (the clip's own forward root motion taken out); 우레 napping on his rock.
// Near one that is awake: its warning -- 우레 from 25 m 「어흥!」 loud, 안개 only from 12 m a low 「그르릉」 -- a sound (the game's sound
// on) and the screen's edges going red. `debug()` for the tests and photos.
const DEFS = {
  ure: { name: '우레', model: 'byeolmaru.tiger', size: 1 /* (383: its paws' spread; 안개 0.82 -- paw 1.73 vs 2.1) */, speed: 13 /* (382 결정 16 A) */, walk: 2.5, run: 10.92, stalk: 0.89, warn: 25, say: '어흥!' }, /* (377: the clips' no-slide paces at 2.4x; 379 speed: the server's run -- the Run played at speed/run) */
  angae: { name: '안개', model: 'byeolmaru.tiger_angae', size: 0.82, speed: 12 /* (382) */, walk: 1.99, run: 8.74, stalk: 0.7, warn: 12, say: '그르릉…' },
};
const PAW_S = 0.84; const RESTING = new Set(['Nap', 'Doze']);
/* (446 결정 108 A: onto his rock and off it on the Pounce at 0.75 -- across its flight (0.36~1.16 s) from where he stood to the rock's top, as
   lib/island-tigers.js hopAt) */
const HOP_RATE = 0.75; const HOP_FROM = 0.27 / HOP_RATE; const HOP_TO = 0.87 / HOP_RATE;
const hopAt = (hp, now) => { const f = Math.min(1, Math.max(0, ((now - hp.at) / 1000 - HOP_FROM) / (HOP_TO - HOP_FROM))); return { x: hp.fx + (hp.tx - hp.fx) * f, z: hp.fz + (hp.tz - hp.fz) * f, y: hp.fy + (hp.ty - hp.fy) * f }; };
const leapAt = (s, len) => (s <= 0 ? 0 : s >= PAW_S ? len : (len * s) / PAW_S); /* (377: on from the run, as lib/island-tigers.js) */
/* (382 assets 159: the attacks -- once each, into them in 0.1 s; the lunge moved on its curve and the turning swipes turned by theirs, as the server
   (lib/island-tigers.js ATTACKS, turnAt, lungeAt)) */
const ONCE = new Set(['Pounce', 'Swipe', 'TurnSwipe', 'TurnSwipeL', 'Lunge']);
const s01 = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const TURN = { TurnSwipe: -1, TurnSwipeL: 1 }; const LUNGE = { ure: 1.21, angae: 0.97 };
const turnAt = (kind, s) => (TURN[kind] || 0) * (Math.PI / 2) * s01(0.06, 0.5, s);
const lungeAt = (id, s) => (LUNGE[id] || 0) * s01(0.14, 0.52, s);
const angleTo = (a, b) => { let d = b - a; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; };

/* D 엉덩이 등뼈 휘기 (결정 18, assets 166 HANDOFF.md; its lib166.mjs pathBends/bend): the hips follow the path the chest went along. The chest
   joint's ground point kept every 0.15 m; the Spine and Hips joints read that far back along it; each joint's turn (clamped) eased in and
   weighted by the clip; Hips, Spine, Chest and Tail1 turned about the world's up, then Hips moved so the chest stays where it was. Distances in
   game m (x2.4), from the files (bones.json); limits in degrees (limits.json) */
const BEND = {
  ure: { chest: 0.518, cs: 1.096, sh: 1.211, ht: 0.867, t12: 0.843 },
  angae: { chest: 0.415, cs: 0.877, sh: 0.969, ht: 0.694, t12: 0.674 },
};
const BEND_LIM = { c: 12, s: 15, t: 30 }; const BEND_STEP = 0.15; const BEND_JUMP = 2.5; /* (m in a frame: 13 m/s at 10 fps is 1.3) */ const BEND_TAU = 0.12; const D2R = Math.PI / 180;
const BEND_OFF = new Set(['Pounce', 'Swipe', 'TurnSwipe', 'TurnSwipeL', 'Lunge', 'Nap', 'Doze', 'Crouch']); /* (0 within 0.15 s) */
const BEND_PARTS = ['Hips', 'Spine', 'Chest', 'Tail1'];
const UP = new THREE.Vector3(0, 1, 0); const bq = new THREE.Quaternion(); const bp = new THREE.Quaternion(); const bv = new THREE.Vector3(); const bw = new THREE.Vector3();
function pointBack(hist, d) {
  let acc = 0;
  for (let k = 1; k < hist.length; k += 1) { const a = hist[k - 1]; const b = hist[k]; const seg = Math.hypot(b[0] - a[0], b[1] - a[1]); if (acc + seg >= d && seg > 1e-9) { const u = (d - acc) / seg; return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]; } acc += seg; }
  const a = hist[hist.length - 2] || hist[0]; const b = hist[hist.length - 1]; const seg = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return [b[0] + ((b[0] - a[0]) / seg) * (d - acc), b[1] + ((b[1] - a[1]) / seg) * (d - acc)];
}
const turnOf = (f, g) => Math.atan2(f[0] * g[1] - f[1] * g[0], f[0] * g[0] + f[1] * g[1]) / D2R;
export function pathBends(hist, heading, L, lim = BEND_LIM) {
  const p0 = hist[0]; const p1 = pointBack(hist, L.cs); const p2 = pointBack(hist, L.cs + L.sh);
  const dS = [p0[0] - p1[0], p0[1] - p1[1]]; const dH = [p1[0] - p2[0], p1[1] - p2[1]];
  const hl = Math.hypot(dH[0], dH[1]) || 1; const p3 = [p2[0] - (dH[0] / hl) * L.ht, p2[1] - (dH[1] / hl) * L.ht]; const p4 = pointBack(hist, L.cs + L.sh + L.ht + L.t12);
  const dT = [p3[0] - p4[0], p3[1] - p4[1]]; const clamp = (x, m) => Math.max(-m, Math.min(m, x));
  return { c: clamp(turnOf(heading, dS), lim.c), s: clamp(turnOf(dS, dH), lim.s), t: clamp(turnOf(dH, dT), lim.t) };
}
function turnWorld(bone, ang) { if (!ang) return; bone.parent.getWorldQuaternion(bp); bq.setFromAxisAngle(UP, ang); bone.quaternion.premultiply(bp.clone().invert().multiply(bq).multiply(bp)); } /* (the next getWorld* call updates the chain it reads) */
/* (166 §3-6: no clip has a Hips position track and many of these turns are one value -- the mixer would not write them again, so each frame the
   bones are put back as the clip left them before its update and kept after it; the bend only on a frame whose update kept them) */
export function bender(c, id) {
  const L = BEND[id]; const b = { hist: [], a: { c: 0, s: 0, t: 0 }, w: 0, stillFor: 0, last: null, bones: null, kept: null, fresh: false };
  const bonesOf = () => { if (b.bones !== null) return b.bones; const found = {}; c.root.traverse((o) => { if (o.isBone && BEND_PARTS.includes(o.name) && !found[o.name]) found[o.name] = o; }); b.bones = BEND_PARTS.every((n) => found[n]) ? found : false; return b.bones; };
  c.beforeMix = () => { if (!b.kept) return; const B = bonesOf(); if (!B) return; B.Hips.position.copy(b.kept.hips); for (const n of BEND_PARTS) B[n].quaternion.copy(b.kept[n]); };
  c.afterMix = () => { const B = bonesOf(); if (!B) return; if (!b.kept) b.kept = { hips: new THREE.Vector3(), ...Object.fromEntries(BEND_PARTS.map((n) => [n, new THREE.Quaternion()])) }; b.kept.hips.copy(B.Hips.position); for (const n of BEND_PARTS) b.kept[n].copy(B[n].quaternion); b.fresh = true; };
  return function bend(dt, yaw, clip) {
    if (!b.fresh) return null; b.fresh = false; const B = bonesOf(); if (!B) return null;
    const fx = Math.sin(yaw); const fz = Math.cos(yaw); const p = c.root.position; const at = [p.x + fx * L.chest, p.z + fz * L.chest];
    const moved = b.last ? Math.hypot(at[0] - b.last[0], at[1] - b.last[1]) : 0; b.last = at; b.stillFor = moved > 0.002 ? 0 : b.stillFor + dt;
    if (moved > BEND_JUMP) { b.hist = []; b.a = { c: 0, s: 0, t: 0 }; } /* (447 Codex #601 ②: seen again after a while, or put somewhere -- no path drawn across the gap) */
    /* (hist[0] the chest now, each frame; hist[1] on the points kept -- a new one when the chest is 0.15 m from the last) */
    if (b.hist.length < 2) b.hist = [at, at.slice()]; else { b.hist[0] = at; if (Math.hypot(at[0] - b.hist[1][0], at[1] - b.hist[1][1]) >= BEND_STEP) b.hist.unshift(at.slice()); }
    { let acc = 0; for (let k = 1; k < b.hist.length; k += 1) { acc += Math.hypot(b.hist[k][0] - b.hist[k - 1][0], b.hist[k][1] - b.hist[k - 1][1]); if (acc > L.cs + L.sh + L.ht + L.t12 + 1) { b.hist.length = k + 1; break; } } }
    /* (the weight: none in the attacks, lying down and the crouch -- 0.15 s; walking and stalking 1, the run 0.6 (its paws gather), 0.3 s;
       standing still 1.5 s, let go over 1 s and the path forgotten -- no jump when it walks on) */
    const goal = BEND_OFF.has(clip) ? 0 : b.stillFor > 1.5 ? 0 : clip === 'Run' ? 0.6 : 1; const rate = BEND_OFF.has(clip) ? 1 / 0.15 : b.stillFor > 1.5 ? 1 : 1 / 0.3;
    b.w = goal > b.w ? Math.min(goal, b.w + rate * dt) : Math.max(goal, b.w - rate * dt);
    if (b.w === 0 && b.stillFor > 1.5) b.hist = [at];
    const want = b.hist.length > 1 ? pathBends(b.hist, [fx, fz], L) : { c: 0, s: 0, t: 0 }; const k = 1 - Math.exp(-dt / BEND_TAU);
    for (const j of ['c', 's', 't']) b.a[j] += (want[j] - b.a[j]) * k;
    const cc = b.a.c * b.w; const ss = b.a.s * b.w; const tt = b.a.t * b.w; if (Math.abs(cc) + Math.abs(ss) + Math.abs(tt) < 0.01) return { c: 0, s: 0, t: 0, w: b.w };
    /* (447 Codex #601 ③: only the chain each step reads -- getWorld* brings a bone's ancestors up to date; the drawing updates the rest once) */
    B.Chest.getWorldPosition(bv);
    turnWorld(B.Hips, -(cc + ss) * D2R); turnWorld(B.Spine, (-cc + (cc + ss)) * D2R); turnWorld(B.Chest, cc * D2R); turnWorld(B.Tail1, -tt * D2R);
    B.Chest.getWorldPosition(bw); const par = B.Hips.parent; B.Hips.position.add(par.worldToLocal(bv.clone()).sub(par.worldToLocal(bw.clone())));
    return { c: cc, s: ss, t: tt, w: b.w };
  };
}

export function createTigerView({ scene, assets, heightAt, serverNow, lowFiles = () => false, T = globalThis.IslandTerrain }) {
  const shown = new Map(); /* id -> { c, s (server state), x, z, yaw } */ let list = []; let warnState = null; let sharedNormal = false;
  const I = T?.dalmaru?.NEW_ISLE; const camp = I?.camp; const peak = I?.peak;
  const inYard = (x, z) => { const P = I?.yard; if (!P) return false; let a = false; for (let i = 0, j = P.length - 1; i < P.length; j = i, i += 1) { const [xi, zi] = P[i]; const [xj, zj] = P[j]; if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) a = !a; } return a; }; /* (결정 86: the taxi terminal's fenced yard, as the server's inPoly) */
  let festSafe = null; /* (1.10.534 356 A: the festival hill's round while it is out, as the server's) */
  const safeAt = (x, z) => Boolean(I) && ((Boolean(festSafe) && Math.hypot(x - festSafe.x, z - festSafe.z) < festSafe.r) || Math.hypot(x - camp.x, z - camp.z) < (camp.safe ?? camp.r + 2) || Math.hypot(x - peak.x, z - peak.z) < (peak.safe ?? 14) || inYard(x, z)); /* (1.10.413 S1: the island's `safe`, as the server) */
  const near = (me) => Boolean(I) && Math.hypot(me.x - I.x, me.z - I.z) < I.r + 120;
  function holder(id) {
    const def = DEFS[id]; const c = { root: new THREE.Group(), mixer: null, actions: {}, want: 'Idle', now: null, gone: false, low: lowFiles(), pauseHidden: true /* (383 Codex #18: no mixer work while hidden) */,
      play(name, again = false) { c.want = name; if (!c.mixer) return; inPlace(c); if (c.now === name && !again) return; const next = c.actions[name] || c.actions.Idle; if (!next) return; const once = ONCE.has(name);
        if (c.now === name) { next.stop(); next.reset(); next.setEffectiveWeight(1); next.play(); return; } /* (tiger review #7: the same attack again from its start at full weight -- no 0.1 s of the bind pose between) */
        next.reset(); next.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity); next.clampWhenFinished = once; next.fadeIn(name === 'Run' && c.now === 'Stalk' ? 0.35 : once ? 0.1 : 0.2).play(); /* (379 assets 158: into the Pounce in 0.1 s; 382 the attacks too) */ if (c.now !== name) c.actions[c.now]?.fadeOut(0.2); c.now = name; } };
    c.bend = bender(c, id); scene.add(c.root); assets.creature([def.model], c); return c;
  }
  // the Pounce's and the Lunge's forward root motion out (the server's leap and lunge move the tiger); 382 the turning swipes' root turn out (the
  // tiger itself turned by the same curve, so the Idle after never turns it back) -- once a clip
  function inPlace(c) {
    for (const name of ['Pounce', 'Lunge', 'TurnSwipe', 'TurnSwipeL']) {
      const clip = c.actions[name]?.getClip(); if (!clip || clip.userData?.inPlace) continue;
      for (const tr of clip.tracks) {
        if ((name === 'Pounce' || name === 'Lunge') && /(^|\.)Root\.position$/.test(tr.name)) for (let k = 2; k < tr.values.length; k += 3) tr.values[k] = 0;
        if (TURN[name] && /(^|\.)Root\.quaternion$/.test(tr.name)) for (let k = 0; k < tr.values.length; k += 4) { tr.values[k] = 0; tr.values[k + 1] = 0; tr.values[k + 2] = 0; tr.values[k + 3] = 1; }
      }
      clip.userData = { ...(clip.userData || {}), inPlace: true };
    }
  }
  // 152e README 2: 안개's normal map is 우레's (the same bytes) -- one on the graphics card
  function shareNormal() {
    if (sharedNormal) return; const a = shown.get('ure')?.c; const b = shown.get('angae')?.c; if (!a?.mixer || !b?.mixer) return;
    let src = null; a.root.traverse((o) => { if (o.isMesh && o.material?.normalMap && !src) src = o.material.normalMap; }); if (!src) return;
    b.root.traverse((o) => { if (o.isMesh && o.material?.normalMap && o.material.normalMap !== src) { const old = o.material.normalMap; o.material.normalMap = src; o.material.needsUpdate = true; old.dispose(); } });
    sharedNormal = true;
  }
  function set(next) { list = Array.isArray(next) ? next.filter((s) => s && DEFS[s.id] && Number.isFinite(s.x) && Number.isFinite(s.z)) : []; for (const s of list) { const h = shown.get(s.id); if (h) { h.s = s; h.at = performance.now(); } } }
  function step(dt, me, on) {
    const want = on && near(me);
    if (!want) { for (const [, h] of shown) { h.c.root.visible = false; h.runAt = null; /* (383 #18: its Run lined up with the server again when seen) */ } warnState = null; warnUi(null); return; }
    const tNow = serverNow();
    for (const s of list) {
      let h = shown.get(s.id); if (!h) { h = { c: holder(s.id), s, at: performance.now(), x: s.x, z: s.z, yaw: s.yaw }; shown.set(s.id, h); }
      h.c.root.visible = true; const def = DEFS[s.id]; const st = h.s;
      let hopY = null;
      if (st.hop) { const p = hopAt(st.hop, tNow); h.x = p.x; h.z = p.z; hopY = p.y; h.yaw = st.yaw; } /* (446: up or down his rock) */
      else if (st.leap) { const along = leapAt((tNow - st.leap.at) / 1000, st.leap.len); h.x = st.leap.x + Math.sin(st.leap.yaw) * along; h.z = st.leap.z + Math.cos(st.leap.yaw) * along; h.yaw = st.leap.yaw; }
      else if (st.attack) { const a = st.attack; const sec = Math.max(0, (tNow - a.at) / 1000); const along = a.kind === 'Lunge' ? lungeAt(s.id, sec) : 0; h.x = a.x + Math.sin(a.yaw) * along; h.z = a.z + Math.cos(a.yaw) * along; h.yaw = a.yaw + turnAt(a.kind, sec); } /* (382: where the attack began, its own move and turn) */
      else {
        const ahead = Math.min(0.3, (performance.now() - h.at) / 1000) * (st.sp || 0); const tx = st.x + Math.sin(st.yaw) * ahead; const tz = st.z + Math.cos(st.yaw) * ahead;
        if (Math.hypot(tx - h.x, tz - h.z) > 10) { h.x = tx; h.z = tz; } else { const k = 1 - Math.exp(-dt * 8); h.x += (tx - h.x) * k; h.z += (tz - h.z) * k; }
        h.yaw += angleTo(h.yaw, st.yaw) * (1 - Math.exp(-dt * 10));
      }
      { /* (383 사용자 「호랑이들이 비탈에서 너무 허공에 떠있는 티가 나는데」: the ground under its four paws -- the body tilted along the slope (pitch), a
           little across it (roll, at most 8°), eased over a few frames, and set so no paw is in the air; a leap's and a lunge's flight and the nap on
           the rock as they were) */
        const air = Boolean(st.leap) || Boolean(st.hop) || st.attack?.kind === 'Lunge' || (st.lift || 0) > 0 || RESTING.has(st.clip);
        let y = heightAt(h.x, h.z) + (hopY ?? (st.lift || 0)); let tp = 0; let tr = 0; const S = def.size || 1; const F = 1.2 * S; const B = 1.15 * S; const W = 0.32 * S;
        const fx = Math.sin(h.yaw); const fz = Math.cos(h.yaw); const lx = Math.cos(h.yaw); const lz = -Math.sin(h.yaw); /* (forward; its left, three's +x) */
        const g = (u, v) => heightAt(h.x + fx * u + lx * v, h.z + fz * u + lz * v); let paws = null;
        if (!air) { paws = [[F, W, g(F, W)], [F, -W, g(F, -W)], [-B, W, g(-B, W)], [-B, -W, g(-B, -W)]]; const front = (paws[0][2] + paws[1][2]) / 2; const back = (paws[2][2] + paws[3][2]) / 2; const left = (paws[0][2] + paws[2][2]) / 2; const right = (paws[1][2] + paws[3][2]) / 2;
          tp = Math.atan2(front - back, F + B); tr = Math.max(-0.14, Math.min(0.14, Math.atan2(left - right, 2 * W))); y = (front * B + back * F) / (F + B); }
        const k = 1 - Math.exp(-dt * 9); h.pitch = (h.pitch || 0) + (tp - (h.pitch || 0)) * k; h.roll = (h.roll || 0) + (tr - (h.roll || 0)) * k;
        if (paws) { const tp2 = Math.tan(h.pitch); const tr2 = Math.tan(h.roll); const gap = Math.min(...paws.map(([u, v, gy]) => y + u * tp2 + v * tr2 - gy)); if (gap > 0) y -= gap; } /* (the lowest paw on the ground, never floating) */
        h.c.root.rotation.order = 'YXZ'; h.c.root.position.set(h.x, y, h.z); h.c.root.rotation.set(-h.pitch, h.yaw, h.roll);
      }
      const again = Boolean(st.attack) && h.attackAt !== st.attack.at; if (st.attack) h.attackAt = st.attack.at; /* (382: a new attack of the same kind plays from its start) */
      h.c.play(st.clip, again);
      const a = h.c.actions[st.clip];
      if (a && again && st.attack) a.time = Math.max(0, Math.min(a.getClip().duration, (tNow - st.attack.at) / 1000)); /* (in step with the server's start) */
      /* (379: the Run at the server's pace from the server's start -- its stride where the server reads it, so a pounce leaves it at 0.40~0.55 s) */
      if (a && st.clip === 'Run' && h.runAt !== st.at) { h.runAt = st.at; const d = a.getClip().duration || 0.6; a.time = ((((tNow - st.at) / 1000) * (def.speed / def.run)) % d + d) % d; }
      if (a && st.hop && st.clip === 'Pounce') { a.time = Math.max(0, Math.min(a.getClip().duration, ((tNow - st.hop.at) / 1000) * HOP_RATE)); a.timeScale = HOP_RATE; } /* (446: the hop's Pounce at the server's time, at 0.75 -- 447 Codex #601 ①: set every frame; the mixer's 50 ms step cap left it half way at 10 fps) */
      else if (a) a.timeScale = st.clip === 'Run' ? def.speed / def.run : st.clip === 'Walk' ? Math.max(0.6, Math.min(1.5, (st.sp || def.walk) / def.walk)) : st.clip === 'Stalk' ? Math.max(0.6, Math.min(1.6, (st.sp || def.stalk) / def.stalk)) : 1;
      h.bent = h.c.bend(dt, h.yaw, h.c.now) || h.bent; /* (D 에셋 166: the hips along the chest's path) */
    }
    for (const [id, h] of shown) if (!list.some((s) => s.id === id)) { h.c.root.visible = false; h.runAt = null; }
    shareNormal();
    // the warning: the nearest awake tiger within its own distance, unless I stand where they never come
    warnState = null;
    if (!safeAt(me.x, me.z)) for (const [id, h] of shown) { if (!h.c.root.visible || RESTING.has(h.s.clip) || h.s.hop) continue; /* (446: going up to nap or just woken -- no roar) */ const d = Math.hypot(h.x - me.x, h.z - me.z); const def = DEFS[id]; if (d < def.warn && (!warnState || d / def.warn < warnState.k)) warnState = { id, name: def.name, say: def.say, d: Math.round(d * 10) / 10, k: d / def.warn }; }
    warnUi(warnState);
  }
  // ---- the warning on the screen and in the ears
  let edge = null; let lastSay = { id: null, at: 0 }; let audio = null;
  function warnUi(w) {
    if (!edge && w) { edge = document.createElement('div'); edge.id = 'tigerWarn'; edge.setAttribute('aria-live', 'polite'); edge.innerHTML = '<span></span>'; document.body.appendChild(edge); }
    if (!edge) return;
    edge.classList.toggle('on', Boolean(w)); edge.style.setProperty('--tiger-k', w ? String(Math.max(0.25, 1 - w.k)) : '0');
    if (!w) return; const now = performance.now();
    if (lastSay.id !== w.id || now - lastSay.at > 6000) { lastSay = { id: w.id, at: now }; edge.querySelector('span').textContent = `${w.name}: ${w.say}`; edge.classList.remove('say'); void edge.offsetWidth; edge.classList.add('say'); sound(w.id); }
  }
  function sound(id) {
    if (document.hidden || window.RoomSound?.isOn?.() === false) return;
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return; if (!audio) { try { audio = new AC(); } catch { return; } }
    const a = audio; if (a.state !== 'running') a.resume().catch(() => {}); const t = a.currentTime + 0.02; const loud = id === 'ure';
    const len = loud ? 1.3 : 1.6; const buf = a.createBuffer(1, Math.floor(a.sampleRate * len), a.sampleRate); const d = buf.getChannelData(0); let last = 0; for (let i = 0; i < d.length; i += 1) { last = last * 0.96 + (Math.random() * 2 - 1) * 0.04; d[i] = last * 8; }
    const src = a.createBufferSource(); src.buffer = buf; const lp = a.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(loud ? 900 : 380, t); lp.frequency.exponentialRampToValueAtTime(loud ? 240 : 160, t + len);
    const o = a.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(loud ? 110 : 62, t); o.frequency.exponentialRampToValueAtTime(loud ? 70 : 48, t + len); const og = a.createGain(); og.gain.value = loud ? 0.35 : 0.22;
    const tremolo = a.createOscillator(); tremolo.frequency.value = loud ? 9 : 22; const tg = a.createGain(); tg.gain.value = loud ? 0.25 : 0.4; const g = a.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(loud ? 0.55 : 0.28, t + (loud ? 0.12 : 0.35)); g.gain.setTargetAtTime(0, t + len * 0.6, len * 0.18);
    tremolo.connect(tg); tg.connect(g.gain); src.connect(lp); o.connect(og); og.connect(lp); lp.connect(g); g.connect(a.destination);
    src.start(t); o.start(t); tremolo.start(t); src.stop(t + len); o.stop(t + len); tremolo.stop(t + len);
  }
  function dispose() { for (const [, h] of shown) { h.c.gone = true; h.c.root.removeFromParent(); } shown.clear(); edge?.remove(); edge = null; audio?.close?.().catch?.(() => {}); audio = null; }
  return { set, step, dispose, warn: () => warnState, setFestSafe: (s) => { festSafe = s || null; },
    debug: () => ({ list: list.map((s) => ({ id: s.id, clip: s.clip, x: s.x, z: s.z })), shown: [...shown].map(([id, h]) => ({ id, visible: h.c.root.visible, loaded: Boolean(h.c.mixer), clip: h.c.now, low: h.c.low, x: Math.round(h.x * 100) / 100, z: Math.round(h.z * 100) / 100, y: Math.round(h.c.root.position.y * 100) / 100, bend: h.bent ? { c: +h.bent.c.toFixed(2), s: +h.bent.s.toFixed(2), t: +h.bent.t.toFixed(2), w: +h.bent.w.toFixed(2) } : null })), sharedNormal, warn: warnState }) };
}
