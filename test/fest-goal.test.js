'use strict';
// N4 섬 전체 목표 (docs/events-2027-framework.md 2-7 · 결정 238 A): everyone's festival stamps added up -- three steps, each step
// reached gives every one who added to it 2 stamps (once; the bonus itself not counted again); leftover stamps put in (질문 6 A).
// Switched off (310); the administrator's own account has it for the device check.
const rmAtExit = require('../test-support/rm-at-exit');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises'); const os = require('node:os'); const path = require('node:path');
const { boot } = require('../test-support/test-server');
const { pinClock } = require('../test-support/fake-clock'); const CLOCK = pinClock();
const F = require('../lib/island-festival');
const T = require('../public/plaza/island-terrain');

test('N4 목표 계산: 각자 몫을 다시 적음(두 번 봐도 한 번), 단계 보너스 한 번, 보너스는 다시 안 셈, 넣은 도장은 더해짐', () => {
  let g = { by: {} }; let a = { stamps: 60 }; const b = { stamps: 50 };
  g = F.goalSet(g, 'a', a); assert.equal(F.goalSet(g, 'a', a), g, '바뀐 게 없으면 같은 문서 (다시 저장 안 함)'); g = F.goalSet(g, 'b', b); assert.equal(F.goalTotal(g), 110); assert.equal(F.goalReached(110), 1);
  const p = F.goalPay(g, a); assert.equal(p.added, F.GOAL.bonus); a = p.doc; g = F.goalSet(g, 'a', a); assert.equal(F.goalTotal(g), 110, '보너스는 목표에 안 셈');
  assert.equal(F.goalPay(g, a).added, 0, '한 번만'); assert.equal(F.goalPay(g, { stamps: 0 }).added, 0, '보태지 않은 사람은 없음');
  assert.equal(F.goalGive(a, 0).error, 'BAD_COUNT'); assert.equal(F.goalGive(a, 99).error, 'NOT_ENOUGH');
  const gv = F.goalGive(a, 10).doc; assert.equal(F.left(gv), 52); g = F.goalSet(g, 'a', gv); assert.equal(F.goalTotal(g), 120);
  g = F.goalSet(g, 'c', { stamps: 400 }); assert.equal(F.goalReached(F.goalTotal(g)), 3); assert.equal(F.goalPay(g, gv).added, 2 * F.GOAL.bonus, '남은 두 단계 몫');
});

test('N4 서버: 꺼진 채(관리자는 보임), 켜면 내 몫 · 남은 도장 넣기 · 모자람', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'fest-goal-')); rmAtExit(dir);
  const { req, issue, enter, admin } = await boot(t, dir, CLOCK);
  const a = await enter(await issue('목표보탬'));
  await req('/api/test/festival/clock', null, { at: Date.parse('2026-11-20T12:00:00+09:00') });
  assert.equal((await req('/api/island/festival', a)).data.goal, null, '꺼짐');
  assert.equal((await req('/api/island/festival/goal', a, { stamps: 1 })).data.error, 'TASK_CLOSED');
  assert.ok((await req('/api/island/festival', admin)).data.goal, '관리자 기기 확인');
  assert.equal((await req('/api/admin/switches', admin, { festGoal: true })).data.switches.festGoal, true);
  await req('/api/plaza/state', a, { x: T.FARM.x, z: T.FARM.z, yaw: 0, moving: false });
  for (let k = 0; k < 3; k += 1) assert.equal((await req('/api/island/festival/harvest', a, {})).status, 200);
  let g = (await req('/api/island/festival', a)).data.goal; assert.equal(g.mine, 3); assert.equal(g.total, 3); assert.deepEqual(g.steps, F.GOAL.steps); assert.equal(g.reached, 0);
  const r = await req('/api/island/festival/goal', a, { stamps: 2 }); assert.equal(r.status, 200, JSON.stringify(r.data)); assert.equal(r.data.goal.mine, 5); assert.equal(r.data.festival.stamps, 1);
  assert.equal((await req('/api/island/festival/goal', a, { stamps: 5 })).data.error, 'NOT_ENOUGH');
  g = (await req('/api/island/festival', a)).data.goal; assert.equal(g.total, 5, '다시 봐도 한 번');
});

test('N7 「가짐」: 지난해 같은 물건을 건네받았거나 그 칭호가 있으면 가짐, 올해 산 것은 받음', () => {
  const C = require('../public/plaza/island-calendar');
  const y27 = C.FESTIVALS.find((f) => f.id === 'harvest-2027'); const piece = y27.shop.find((g) => g.kind === 'furniture'); const title = y27.shop.find((g) => g.kind !== 'furniture' && g.title);
  const had = F.hadOf(y27, [`harvest-2026:${piece.id}`, `harvest-2027:other`], new Set(title ? [title.title] : []));
  assert.ok(had.has(piece.id), '지난해 가구'); if (title) assert.ok(had.has(title.id), '가진 칭호');
  assert.equal(F.hadOf(y27, [`harvest-2027:${piece.id}`], new Set()).has(piece.id), false, '올해 것은 가짐이 아님 (받음)');
  const v = F.view(y27, { owned: [] }, Date.parse('2027-11-20T12:00:00+09:00'), had); assert.equal(v.shop.find((g) => g.id === piece.id).had, true);
  const v2 = F.view(y27, { owned: [piece.id] }, Date.parse('2027-11-20T12:00:00+09:00'), had); assert.equal(v2.shop.find((g) => g.id === piece.id).had, undefined, '올해 사면 받음만');
});
