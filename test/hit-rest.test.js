'use strict';
// 맞히기 나머지 (결정 205 · 229 A): Rapier's ray along any way (a snowball's step, the bobber's arc) -- what it meets, and whether that
// is a circle's whole-height column (judged by its thing's height on the page: a lob over a fort's wall flies on); the 「낚시 찌 길」
// switch (off by default, 310; the administrator's own account has it for the device check)
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path'); const fs = require('node:fs'); const os = require('node:os');
const { pathToFileURL } = require('node:url');
const rmAtExit = require('../test-support/rm-at-exit');
const { boot } = require('../test-support/test-server');

const loadWalk = async () => { const tmp = path.join(os.tmpdir(), `rapier-walk-hit-${process.pid}.mjs`); fs.copyFileSync(path.join(__dirname, '..', 'public', 'plaza', 'rapier-walk.js'), tmp); try { return await import(pathToFileURL(tmp).href); } finally { fs.rmSync(tmp, { force: true }); } };

test('맞히기 나머지: Rapier 선 — 처음 닿는 것 · 원 기둥 여부 · 꺼진 원은 지나감', async () => {
  const { createRapierWalk } = await loadWalk();
  const wall = { x: 0, z: 10, r: 1, h: 1.2 }; const gone = { x: 0, z: 5, r: 1, off: true };
  const w = await createRapierWalk({ load: () => import('@dimforge/rapier3d-compat'), radius: 0.45, solids: [wall, gone], blocks: (o) => !o.off });
  const s = Math.SQRT1_2; const h = w.castSeg(0, 1, 0, 0, 0, 1, 20);
  assert.ok(h && Math.abs(h.d - 9) < 0.05, `벽 앞면에서 멈춤 (꺼진 원은 지나감): ${h?.d}`); assert.equal(h.o, wall); assert.equal(h.column, true, '모델 없는 원 = 기둥');
  const up = w.castSeg(0, 1, 0, 0, s, s, 20); assert.ok(up && up.column, '기둥은 높이 끝이 없음 -- 높이는 화면이 그 물건의 h로 판단');
  assert.equal(w.castSeg(5, 1, 0, 0, 0, 1, 20), null, '옆으로 비켜 가면 아무것도 없음');
  assert.equal(w.castSeg(0, 1, 0, 0, 0, 1, 8), null, '닿기 전 길이까지만');
  w.free();
});

test('낚시 찌 길 스위치: 꺼진 채(관리자는 켜짐), 켜면 모두', async (t) => {
  const dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'hit-rest-')); rmAtExit(dir);
  const server = await boot(t, dir); const { req } = server; const a = await server.enter(await server.issue('찌손님'));
  assert.equal((await req('/api/island/festival', a)).data.fishLine, false);
  assert.equal((await req('/api/island/festival', server.admin)).data.fishLine, true, '관리자 기기 확인');
  assert.equal((await req('/api/admin/switches', server.admin, { fishLine: true })).data.switches.fishLine, true);
  assert.equal((await req('/api/island/festival', a)).data.fishLine, true);
});
