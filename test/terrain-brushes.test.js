'use strict';
// 동산 다듬기 (gamecenter-notes docs/terrain-paint-design-20261025.md 3): the shapes added to the ground's formula stay in open
// ground -- no walk, door, house, stair end, bridge end, lot, water or shore inside a round (so every one of them stands at
// the height it had: nothing there changed), and their slopes stay walkable (the ledge a short step)
const test = require('node:test');
const assert = require('node:assert/strict');
const T = require('../public/plaza/island-terrain.js');

const ON = T.MAP === 'dalmaru';
test('동산 다듬기: 모양마다 빈 땅에(길·문·집·계단·다리·집터·물·바닷가 밖), 비탈은 걸을 수 있음(walkable 0.9 아래)', { skip: !ON && '달마루섬 전용' }, () => {
  const D = T.dalmaru; const B = typeof T.bridges === 'function' ? T.bridges() : T.bridges; const S = T.STAIRS; const LOTS = require('../public/plaza/island-home.js').LOTS;
  const points = [...Object.keys(T.SPOTS).map((id) => T.facilityDoor(id)).filter(Boolean), ...T.BUILDINGS, ...T.COTTAGES, ...LOTS,
    ...B.flatMap((b) => [-1, 1].map((s) => ({ x: b.x + b.ux * b.half * s, z: b.z + b.uz * b.half * s }))), { x: S.x, z: S.z }, { x: S.x + S.ux * S.len, z: S.z + S.uz * S.len }, ...D.POOLS, ...D.HEAD_PONDS];
  const P = D.PLAZA; const problems = [];
  for (const b of D.BRUSHES) {
    const name = `${b.kind}(${b.x},${b.z})`;
    if (T.walkDist(b.x, b.z) < b.r + 1) problems.push(`${name}: 길`);
    if (T.coastDist(b.x, b.z) < b.r + 4) problems.push(`${name}: 바닷가`);
    if (Math.max(Math.abs(b.x - P.x) - P.hw, P.d0 - b.z, b.z - P.d1) < b.r + 3) problems.push(`${name}: 대청마당`);
    for (const p of points) if (Math.hypot(p.x - b.x, p.z - b.z) < b.r + (p.r || 0) + 3) problems.push(`${name}: ${p.id || p.kind || ''}(${Math.round(p.x)},${Math.round(p.z)})`);
    for (const r of D.RIVERS) for (const [x, z] of r.pts) if (Math.hypot(x - b.x, z - b.z) < b.r + r.w + 3) problems.push(`${name}: 강`);
    let steep = 0;
    for (let a = 0; a < 48; a += 1) for (let d = 0; d < b.r; d += 0.5) { const x = b.x + Math.cos((a / 48) * Math.PI * 2) * d; const z = b.z + Math.sin((a / 48) * Math.PI * 2) * d; steep = Math.max(steep, Math.hypot(T.heightAt(x + 0.25, z) - T.heightAt(x - 0.25, z), T.heightAt(x, z + 0.25) - T.heightAt(x, z - 0.25)) / 0.5); }
    if (steep > 0.85) problems.push(`${name}: 비탈 ${steep.toFixed(2)}`);
  }
  { /* (399 A 행사 언덕: the ramp -- every point it raises, its run-out and field the same: open ground, walkable banks) */
    const H = D.SLED_HILL; let steep = 0; const hit = new Set();
    for (let x = H.x - 60; x <= H.x + 60; x += 1) for (let z = H.z - 60; z <= H.z + 60; z += 1) {
      if (!D.onSledHill(x, z)) continue;
      if (T.walkDist(x, z) < 1) hit.add('길'); if (T.coastDist(x, z) < 4) hit.add('바닷가');
      for (const b of D.BRUSHES) if (Math.hypot(b.x - x, b.z - z) < b.r) hit.add(`${b.kind}(${b.x},${b.z})`);
      for (const p of points) if (Math.hypot(p.x - x, p.z - z) < (p.r || 0) + 3) hit.add(`${p.id || p.kind || ''}(${Math.round(p.x)},${Math.round(p.z)})`);
      steep = Math.max(steep, Math.hypot(D.heightAt(x + 0.25, z) - D.heightAt(x - 0.25, z), D.heightAt(x, z + 0.25) - D.heightAt(x, z - 0.25)) / 0.5); /* (its own formula: the island's eases onto the 2 m drawn ground on a bend -- what is walked checked next) */
      if (!T.walkable(x, z)) hit.add(`못 걷는 곳(${x},${z})`);
      for (const p of T.PADS || []) if (Math.hypot(p.x - x, p.z - z) < p.r + 6) hit.add(`평평한 터(${Math.round(p.x)},${Math.round(p.z)})`); /* (a pad levels 5 m round it) */
    }
    for (const h of hit) problems.push(`행사 언덕: ${h}`); if (steep > 0.85) problems.push(`행사 언덕: 비탈 ${steep.toFixed(2)}`);
    assert.ok(T.heightAt(H.x, H.z) - T.heightAt(H.x + Math.sin(H.yaw) * (H.len + 4), H.z + Math.cos(H.yaw) * (H.len + 4)) > H.h - 1, '언덕이 섰음');
    /* (412 · 사용자 12-14: the hill's named round holds all of it, and nothing grows there -- no weed's place, no scattered piece's, no tree) */
    const E = D.EVENT_HILL; for (let x = H.x - 60; x <= H.x + 60; x += 2) for (let z = H.z - 60; z <= H.z + 60; z += 2) if (D.onSledHill(x, z) && !D.inEventHill(x, z)) problems.push(`행사 구역 밖 언덕(${x},${z})`);
    const W = require('../lib/island-weeds.js'); assert.ok(W.BASE.length > 100, '잡초 자리 읽힘');
    assert.deepEqual(W.BASE.filter((w) => D.inEventHill(w.x, w.z)).map((w) => w.id), [], '행사 구역에 잡초 자리 없음');
    for (let x = E.x - E.r; x <= E.x + E.r; x += 1.5) for (let z = E.z - E.r; z <= E.z + E.r; z += 1.5) if (D.inEventHill(x, z) && T.settledSpot(x, z)) { problems.push(`행사 구역에 자라는 자리(${x},${z})`); break; }
    const lamps = T.nature().lampSpots || []; assert.deepEqual(T.natureSolids().filter((o) => D.inEventHill(o.x, o.z) && !lamps.some((l) => Math.hypot(l.x - o.x, l.z - o.z) < 0.01)).map((o) => `${o.x},${o.z}`), [], '행사 구역에 나무 · 바위 없음 (길가 등불은 그대로)');
  }
  assert.deepEqual(problems, []);
  // (검토: trees went missing round the shapes) the scenery is picked on the ground before the shapes -- only what would
  // stand on a steep new bank is left out, nothing else moves: no tree or bush on a bank, and the counts as they were
  const N = T.nature(); const onBank = (o) => D.BRUSHES.some((b) => Math.hypot(o.x - b.x, o.z - b.z) < b.r) && Math.hypot(T.heightAt(o.x + 1, o.z) - T.heightAt(o.x - 1, o.z), T.heightAt(o.x, o.z + 1) - T.heightAt(o.x, o.z - 1)) / 2 >= 0.4;
  assert.deepEqual([...N.trees, ...N.bushes].filter(onBank), []);
  assert.ok(N.trees.length >= 360 /* (T1 길 넓히기: none in the taxi road's lanes and walks -- 382 → 367) */ /* (1.10.342: the whole ridge-top quarry, notes §9-4 -- 405 → 382) */ && N.bushes.length >= 505 && N.flowers.length >= 60, JSON.stringify([N.trees.length, N.bushes.length, N.flowers.length])); // (1.10.323 채석장: its ground and the 79 m walk took about ten trees, 410 → 407)
  assert.ok(D.BRUSHES.length >= 4 && Math.abs(T.heightAt(D.BRUSHES[1].x, D.BRUSHES[1].z) - T.heightAt(D.BRUSHES[1].x + D.BRUSHES[1].r + 1, D.BRUSHES[1].z)) > 1); // (a mound does stand)
});
