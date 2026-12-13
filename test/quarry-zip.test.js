'use strict';
// 4ef09a35 채석장 짚라인 (374 답 기다림, 추천 A로 먼저): from the quarry's east cliff top down to the floor inside -- down only; out with the 「짚라인」
// switch (off by default, 310), the administrator's own account seeing it for the device check
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const rmAtExit = require('../test-support/rm-at-exit');
const { boot } = require('../test-support/test-server');
const T = require('../public/plaza/island-terrain.js');
const Q = require('../public/plaza/island-quarry.js');

test('짚라인 길: 사다리 → 줄 따라 내려가기만, 절벽 끝 난간 위로 넘고, 끝은 걸을 수 있는 땅 0.3~1 m 위', () => {
  const Z = Q.ZIP; const door = Q.zipPoint(Z.door);
  assert.ok(T.walkable(door.x, door.z), '타는 곳은 채석장 위 땅'); assert.ok(T.heightAt(door.x, door.z) > 20);
  let lastS = -Infinity; let lastY = Infinity;
  for (let t = Z.UP_MS; t <= Z.UP_MS + Z.MS; t += 100) { const r = Q.zipAt(t); assert.ok(r.s >= lastS - 1e-9, '뒤로 안 감'); assert.ok(r.y <= lastY + 1e-9, '올라가지 않음'); lastS = r.s; lastY = r.y;
    if (r.s > 1.5 && r.s < Z.end - 0.5) assert.ok(r.y - T.heightAt(r.x, r.z) > 0.8, `땅 · 난간 위로 s=${r.s.toFixed(1)}`); }
  const end = Q.zipAt(Z.UP_MS + Z.MS); assert.equal(end.done, true); assert.ok(T.walkable(end.x, end.z), '내리는 곳은 걸을 수 있는 땅');
  const drop = end.y - T.heightAt(end.x, end.z); assert.ok(drop > 0.3 && drop < 1, `내리는 높이 ${drop}`);
  assert.ok(T.heightAt(door.x, door.z) - T.heightAt(end.x, end.z) > 18, '절벽 아래까지');
  const N = T.nature(); const trees = [...N.trees, ...(N.forest?.big || []), ...N.palms].filter((o) => { const l = Q.zipLocal(o.x, o.z); return l.s > 27 && l.s < Z.len + 1 && Math.abs(l.u) < 1.6 * (o.s || 1) + 0.8; });
  assert.deepEqual(trees, [], '낮아지는 끝쪽 줄 아래 나무 없음 (나무는 비우지 않고 줄 방향을 비킴)');
  assert.deepEqual([...T.structureSolids(), ...T.villageSolids(), ...T.natureSolids()].filter((o) => { const l = Q.zipLocal(o.x, o.z); return l.s > Z.len - 3 && l.s < Z.len + 1.5 && Math.abs(l.u) < (o.r || 0) + 1; }), [], '아래 기둥 · 내리는 곳 비어 있음');
  const rocks = Q.solidsOf().filter((o) => Q.zipSolids().some((s) => Math.hypot(o.x - s.x, o.z - s.z) < o.r + s.on + 0.6));
  assert.deepEqual(rocks, [], '망루 · 기둥이 채석장 바위 · 소품과 안 겹침');
});

test('짚라인 서버: 스위치 꺼져 있으면 손님에게 안 나옴(관리자는 보임), 켜면 나옴 · 동작 zip 받아 줌', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'quarry-zip-')); rmAtExit(dir);
  const server = await boot(t, dir); const { req } = server; const a = await server.enter(await server.issue('짚라인손님'));
  assert.equal((await req('/api/island/festival', a)).data.zip, false, '꺼진 채');
  { const d0 = Q.zipPoint(Q.ZIP.door); const c = await server.enter(await server.issue('몰래손님')); await req('/api/plaza/state', c, { x: d0.x, z: d0.z, yaw: 0, moving: false, act: 'zip', actN: 1 });
    const w = await server.enter(await server.issue('보는손님')); await req('/api/plaza/state', w, { x: d0.x + 3, z: d0.z, yaw: 0, moving: false });
    const sneak = (await req('/api/test/plaza-snapshot', w)).data.players.find((p) => p.name === '몰래손님'); assert.ok(sneak, '보임'); assert.equal(sneak.act ?? null, null, '꺼져 있으면 서버가 zip 동작 안 받음 (#704 검토)'); }
  assert.equal((await req('/api/island/festival', server.admin)).data.zip, true, '관리자 기기 확인');
  assert.equal((await req('/api/admin/switches', server.admin, { zipline: true })).data.switches.zipline, true);
  assert.equal((await req('/api/island/festival', a)).data.zip, true);
  const d = Q.zipPoint(Q.ZIP.door); assert.equal((await req('/api/plaza/state', a, { x: d.x, z: d.z, yaw: 0, moving: false, act: 'zip', actN: 1 })).status, 200);
  const b = await server.enter(await server.issue('구경손님')); await req('/api/plaza/state', b, { x: d.x + 3, z: d.z, yaw: 0, moving: false });
  assert.equal((await req('/api/test/plaza-snapshot', b)).data.players.find((p) => p.name === '짚라인손님')?.act, 'zip', '다른 사람에게 매달린 모습');
});
