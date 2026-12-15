'use strict';
// 4ef09a35 채석장 짚라인 (374 A): from the quarry's east cliff top down to the floor inside, and (schedule 6) back up a second
// cable beside it, as a ski lift's -- out always (its switch gone)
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

test('짚라인 올라가는 줄(schedule 6): 옆 줄 따라 아래에서 위로, 땅 위로 지나고, 위에서 내려 사다리로 땅까지 · 그 아래 나무 없음', () => {
  const Z = Q.ZIP; const foot = Q.zipUpPoint(Z.end); assert.ok(T.walkable(foot.x, foot.z), '타는 곳은 채석장 바닥');
  const first = Q.zipUpAt(0); const lift = first.y - T.heightAt(first.x, first.z); assert.ok(lift > 0.3 && lift < 1, `매달리는 높이 ${lift}`);
  let lastS = Infinity; let lastY = -Infinity;
  for (let t = 0; t <= Z.up.MS; t += 100) { const r = Q.zipUpAt(t); assert.ok(r.s <= lastS + 1e-9, '아래로 안 감'); assert.ok(r.y >= lastY - 1e-9, '내려가지 않음'); lastS = r.s; lastY = r.y;
    if (r.s > 1.5 && r.s < Z.end - 0.5) assert.ok(r.y - T.heightAt(r.x, r.z) > 0.8, `땅 · 난간 위로 s=${r.s.toFixed(1)}`); }
  assert.ok(Math.abs(Q.zipUpAt(Z.up.MS - 1).y - (Z.ground + Z.deck)) < 0.05, '위에서는 판 높이');
  const end = Q.zipUpAt(Z.up.MS + Z.up.OFF_MS); assert.equal(end.done, true); const door = Q.zipPoint(Z.door); assert.ok(Math.hypot(end.x - door.x, end.z - door.z) < 0.01 && Math.abs(end.y - Z.ground) < 0.01, '문 앞 땅');
  { const foot = Q.zipSolids()[0]; assert.ok(Math.hypot(end.x - foot.x, end.z - foot.z) > foot.on + 0.3, '551 검토 2: 탑 발 고체 밖에서 끝남'); assert.ok(Math.abs(T.heightAt(end.x, end.z) - Z.ground) < 0.3, `문 앞 땅 높이 ${T.heightAt(end.x, end.z)}`); }
  const N = T.nature(); const trees = [...N.trees, ...(N.forest?.big || []), ...N.palms].filter((o) => { const l = Q.zipLocal(o.x, o.z); return l.s > 27 && l.s < Z.len + 1 && Math.abs(l.u - Z.up.u) < 1.6 * (o.s || 1) + 0.8; });
  assert.deepEqual(trees, [], '올라가는 줄 낮은 끝 아래 나무 없음');
  const rocks = Q.solidsOf().filter((o) => { const l = Q.zipLocal(o.x, o.z); return l.s > 0 && l.s < Z.len + 1 && Math.abs(l.u - Z.up.u) < o.r + 0.8; });
  assert.deepEqual(rocks, [], '줄 아래 채석장 바위 없음');
});

test('짚라인 서버: 늘 나옴(스위치 없음, schedule 6) · 동작 zip · zipup 받아 줌, 다른 사람에게 보임', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'quarry-zip-')); rmAtExit(dir);
  const server = await boot(t, dir); const { req } = server; const a = await server.enter(await server.issue('짚라인손님'));
  assert.equal((await req('/api/island/festival', a)).data.zip, true, '손님에게도 늘 나옴');
  assert.equal('zipline' in (await req('/api/admin/switches', server.admin)).data.switches, false, '운영 스위치 칸 없음');
  const d = Q.zipPoint(Q.ZIP.door); assert.equal((await req('/api/plaza/state', a, { x: d.x, z: d.z, yaw: 0, moving: false, act: 'zip', actN: 1 })).status, 200);
  { const u = Q.zipUpPoint(Q.ZIP.end); const c = await server.enter(await server.issue('올라가는손님')); await req('/api/plaza/state', c, { x: u.x, z: u.z, yaw: 0, moving: false, act: 'zipup', actN: 1 });
    const up = (await req('/api/test/plaza-snapshot', a)).data.players.find((p) => p.name === '올라가는손님'); assert.equal(up?.act, 'zipup', '올라가는 줄 동작도 받음'); }
  const b = await server.enter(await server.issue('구경손님')); await req('/api/plaza/state', b, { x: d.x + 3, z: d.z, yaw: 0, moving: false });
  assert.equal((await req('/api/test/plaza-snapshot', b)).data.players.find((p) => p.name === '짚라인손님')?.act, 'zip', '다른 사람에게 매달린 모습');
});
