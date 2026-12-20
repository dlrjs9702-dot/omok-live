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
  { const r1 = F.goalGive(a, 5, 'rid-1').doc; const r2 = F.goalGive(r1, 5, 'rid-1'); assert.equal(r2.same, true); assert.equal(F.left(r2.doc), F.left(a) - 5, 'Codex 541 A1: 같은 요청 다시 -- 한 번만'); assert.equal(F.left(F.goalGive(r1, 5, 'rid-2').doc), F.left(a) - 10); }
  { const r1 = F.goalGive(a, 1, 'A').doc; const r2 = F.goalGive(r1, 1, 'B').doc; const again = F.goalGive(r2, 1, 'A'); assert.equal(again.same, true, 'Codex 561~600 P1 · 567: 다른 탭 B 뒤의 A 재시도 -- 한 번만'); assert.equal(F.left(again.doc), F.left(a) - 2); assert.equal(F.goalGive({ ...a, giveRid: 'old' }, 1, 'old').same, true, '옛 기록의 마지막 ID'); }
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
  { const b = await enter(await issue('목표말없이')); await req('/api/plaza/state', b, { x: T.FARM.x, z: T.FARM.z, yaw: 0, moving: false }); /* (Codex 541 A2: stamps earned, the festival never looked at again -- counted all the same) */
    for (let k = 0; k < 2; k += 1) assert.equal((await req('/api/island/festival/harvest', b, {})).status, 200);
    let total = 0; for (let k = 0; k < 20 && total !== 7; k += 1) { await new Promise((ok) => setTimeout(ok, 100)); total = (await req('/api/island/festival', a)).data.goal.total; } /* (set just after the answer) */
    assert.equal(total, 7, '다른 사람이 안 봐도 그 몫이 들어감'); }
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

test('N5 지점 지나기: 하루 한 번씩, 다 지나면 할 일 끝(도장), 밤 시간 칸, 다음 날 다시', () => {
  const C = require('../public/plaza/island-calendar');
  const fest = { id: 'x', start: '2027-03-01', end: '2027-03-31', shop: [], tasks: { walk: { name: '깃발 지나기', stamps: 1, perDay: 1, points: [{ x: 0, z: 0 }, { x: 10, z: 0 }, { x: 20, z: 0 }] }, moon: { name: '달맞이', stamps: 1, perDay: 1, hours: [20, 24], points: [{ x: 5, z: 5 }] } } };
  const noon = Date.parse('2027-03-10T12:00:00+09:00'); let doc = {};
  let s = F.passPoint(fest, doc, 'walk', 1, noon); assert.equal(s.done, false); doc = s.doc;
  assert.equal(F.passPoint(fest, doc, 'walk', 1, noon).error, 'PASSED'); assert.equal(F.passPoint(fest, doc, 'walk', 7, noon).error, 'BAD_TASK');
  doc = F.passPoint(fest, doc, 'walk', 0, noon).doc; s = F.passPoint(fest, doc, 'walk', 2, noon); assert.equal(s.done, true);
  const a = F.award(fest, s.doc, 'walk', noon); assert.equal(a.added, 1); doc = a.doc;
  assert.equal(F.passPoint(fest, doc, 'walk', 0, noon).error, 'TASK_DONE', '하루 한 번');
  assert.equal(F.passPoint(fest, doc, 'walk', 0, noon + 86400000).done, false, '다음 날 처음부터');
  assert.equal(F.passPoint(fest, {}, 'moon', 0, noon).error, 'TASK_CLOSED', '낮에는 달맞이 안 됨'); assert.equal(C.taskOpen(fest, 'moon', Date.parse('2027-03-10T21:00:00+09:00')), true);
  const v = F.view(fest, s.doc, noon); const w = v.tasks.find((t) => t.id === 'walk'); assert.deepEqual([w.points.length, w.passed], [3, []], "완주하면 다음 바퀴");
});

test('N3 계절 장식 · 날림: 행사가 정하면 그 기간에만, 정하지 않은 지금 행사는 없음(옛 규칙 그대로)', () => {
  const C = require('../public/plaza/island-calendar');
  const fest = { start: '2027-03-01', end: '2027-03-31', decor: 'winter', fall: 'spring' }; const at = (d) => Date.parse(`${d}T12:00:00+09:00`);
  assert.deepEqual([C.decorOf(fest, at('2027-03-10')), C.fallOf(fest, at('2027-03-10'))], ['winter', 'spring']);
  assert.deepEqual([C.decorOf(fest, at('2027-04-01')), C.fallOf(fest, at('2027-04-01'))], [null, null], '기간 밖');
  for (const f of C.FESTIVALS) assert.deepEqual([C.decorOf(f, at(f.start)), C.fallOf(f, at(f.start))], [null, null], `${f.id}: 아직 정한 행사 없음`);
});

test('네온 P2-1 · P3-1: 내 도장으로 단계를 넘긴 그 순간 보너스 · 완주 뒤 하루 두 번이면 2회차', () => {
  const doc = { stamps: 1 }; const g0 = { by: { other: F.GOAL.steps[0] - 1 } };
  const g1 = F.goalSet(g0, 'me', doc); const p = F.goalPay(g1, doc); assert.equal(p.added, F.GOAL.bonus, '먼저 내 몫을 적고 나서 지급(서버 festGoalLook 순서)');
  assert.equal(F.goalSet(g1, 'me', p.doc), g1, '받은 보너스는 몫에 안 셈');
  const fest = { id: 'x', start: '2027-03-01', end: '2027-03-31', shop: [], tasks: { walk: { name: '깃발', stamps: 1, perDay: 2, points: [{ x: 0, z: 0 }, { x: 9, z: 0 }] } } };
  const noon = Date.parse('2027-03-10T12:00:00+09:00'); let d = F.passPoint(fest, {}, 'walk', 0, noon).doc; let s = F.passPoint(fest, d, 'walk', 1, noon); assert.equal(s.done, true);
  d = F.award(fest, s.doc, 'walk', noon).doc; assert.equal(F.passPoint(fest, d, 'walk', 0, noon).done, false, '2회차 시작');
});

test('Codex 541 B2: 바꾼 가구가 창고에 안 들어갔으면 가판대에 「받기」(owed), 들어가면 「받음」', () => {
  const C = require('../public/plaza/island-calendar'); const ms = Date.parse('2026-12-22T12:00:00+09:00'); const fest = C.festivalAt(ms);
  const g = fest.shop.find((x) => x.kind === 'furniture'); const at = (doc) => F.view(fest, doc, ms).shop.find((x) => x.id === g.id);
  const bought = { stamps: 99, spent: g.stamps, owned: [g.id], atomic: { [g.id]: true } };
  assert.deepEqual([at(bought).owned, at(bought).owed], [true, true]);
  assert.equal(at({ ...bought, handed: [g.id] }).owed, undefined); assert.equal(at({ stamps: 99 }).owed, undefined);
});
