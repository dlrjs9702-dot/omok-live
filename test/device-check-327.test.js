'use strict';
// 결정 327 기기 점검: pressed in 대청마당 only; meanwhile the account's poses and island actions refused (nothing counted), the others shown it
// where it pressed 「점검 중」; the end or leaving the island puts it back there; once in 10 minutes
const rmAtExit = require('../test-support/rm-at-exit');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const { boot } = require('../test-support/test-server');

test('327 기기 점검: 대청마당에서만 · 점검 중 판정 무시 · 끝나면 원래 자리 · 10분에 한 번', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'check327-')); rmAtExit(dir);
  const s = await boot(t, dir); const { req, admin } = s;
  const k = await s.issue('점검손님'); const a = await s.enter(k);
  await req('/api/plaza/state', a, { x: 0, z: -80, yaw: 0 });
  assert.equal((await req('/api/island/check/start', a, {})).status, 403, '문제 기록이 허용된 계정만');
  await req(`/api/admin/keys/${k.id}/issues`, admin, { allowed: true });
  await req('/api/plaza/state', a, { x: -100, z: -20, yaw: 0 });
  { const off = await req('/api/island/check/start', a, {}); assert.equal(off.status, 409); assert.match(JSON.stringify(off.data), /대청마당에서 눌러 주세요/); }
  await req('/api/plaza/leave', a, {}); await req('/api/plaza/state', a, { x: 1, z: -80, yaw: 0 });
  const st = await req('/api/island/check/start', a, {}); assert.equal(st.status, 200); assert.deepEqual([st.data.x, st.data.z], [1, -80]);
  assert.equal((await req('/api/plaza/state', a, { x: 120, z: 60, yaw: 0 })).status, 409, '점검 중 자리는 받지 않음');
  assert.equal((await req('/api/island/bag/auto', a, { on: false })).status, 409, '점검 중 섬 일은 안 셈');
  const end = await req('/api/island/check/end', a, { phone: false, gpu: 'x', rows: [{ place: 'plaza', stand: { fps: 60, min: 55, over50: 0 }, walk: { fps: 58, min: 50, over50: 1, shake: 0.4 } }], tierChanges: 0 });
  assert.deepEqual([end.data.ended, end.data.x, end.data.z], [true, 1, -80], '원래 자리로');
  const back = await req('/api/plaza/state', a, { x: 1.2, z: -80, yaw: 0 }); assert.equal(back.status, 200); assert.equal(back.data.corrected, false);
  assert.ok(s.logs().split('\n').some((l) => l.startsWith('[perf] ') && l.includes('"check":true') && !l.includes('점검손님')), '[perf] 한 줄, 이름 없이');
  assert.equal((await req('/api/island/check/start', a, {})).status, 429, '10분에 한 번');
});

test('327 기기 점검: 섬을 떠나면 점검이 끝나고 자리는 누른 곳', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'check327b-')); rmAtExit(dir);
  const s = await boot(t, dir); const { req, admin } = s;
  const k = await s.issue('끊김손님'); const a = await s.enter(k); await req(`/api/admin/keys/${k.id}/issues`, admin, { allowed: true });
  await req('/api/plaza/state', a, { x: 2, z: -84, yaw: 0 });
  assert.equal((await req('/api/island/check/start', a, {})).status, 200);
  await req('/api/plaza/state', a, { x: 120, z: 60, yaw: 0 });
  await req('/api/plaza/leave', a, {});
  assert.equal((await req('/api/island/check/end', a, {})).data.ended, false, '떠날 때 이미 끝남');
  assert.equal((await req('/api/island/bag/auto', a, { on: false })).status === 409, false);
  const again = await req('/api/plaza/state', a, { x: 2, z: -84, yaw: 0 }); assert.equal(again.status, 200); assert.deepEqual([again.data.x, again.data.z], [2, -84]);
});
