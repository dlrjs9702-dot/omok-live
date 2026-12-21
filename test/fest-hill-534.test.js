'use strict';
// 1.10.534 행사 언덕 (747f37c0, 355 A · 356 A): the big sled run down 별마루섬's south hill -- on the ground itself, its lane clear of the wood
// and off every walk, its round the tigers' safe place while it is out; out only with the 「행사 언덕」 switch in 크리스마스 or 겨울방학 (310)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const rmAtExit = require('../test-support/rm-at-exit');
const { boot } = require('../test-support/test-server');
const T = require('../public/plaza/island-terrain.js');
const X = require('../public/plaza/xmas-play.js');

test('행사 언덕 썰매 길: 땅 높이 따라 내려가고, 숲 · 걷는 길 · 택시 길과 안 겹침', () => {
  const B = X.BIG(); const end = B.end;
  assert.ok(end > B.len && end <= B.len + B.run + 0.01, `끝 ${end}`); assert.ok(B.ms > 5000 && B.ms < 7000, `${B.ms} ms`); /* (사용자 12-15 「너무 느려」: 8.1 s -> 6.2 s) */
  for (let i = 1; i < B.table.length; i += 1) assert.ok(B.table[i][1] >= B.table[i - 1][1], '뒤로 안 감');
  assert.ok(B.y(0) - B.y(B.len) > 6.5, '409 A: 7 m 가까이 내려감');
  for (let s = -2; s <= end + 1; s += 1) { const p = B.at(s); assert.ok(T.walkDist(p.x, p.z) > 6, `걷는 길과 떨어짐 s=${s}`); assert.ok(T.walkable(p.x, p.z), `걸을 수 있는 땅 s=${s}`); }
  const onLane = T.natureSolids().filter((o) => { const l = X.bigLocal(o.x, o.z); return l.s > -3 && l.s < end + 1 && Math.abs(l.u) < B.half + 0.4 + (o.r || 0); });
  assert.deepEqual(onLane, [], '나무 · 바위 없음');
  const R = require('../public/plaza/island-taxi.js'); for (const road of R.ROADS || [R.ROUTE]) for (const [x, z] of road.pts || road) { const l = X.bigLocal(x, z); assert.ok(!(l.s > -6 && l.s < end + 6 && Math.abs(l.u) < 8), '택시 길 비켜 둠'); }
  const r = X.bigAt(B.ms); assert.equal(r.done, true); assert.ok(X.onBig(r.x, r.z));
});

test('356 A 호랑이: 행사 언덕이 나와 있는 동안 둘레는 안전 구역', () => {
  const tigers = require('../lib/island-tigers.js').createTigers({ T, P: require('../public/plaza/isle2-props.js') }); const B = X.BIG(); const p = B.at(B.len * 0.7);
  assert.equal(tigers.huntable(p.x, p.z), false, '409 A: 달마루섬 F -- 호랑이 땅 아님'); tigers.setFestSafe(B.safe);
  assert.equal(tigers.huntable(p.x, p.z), false); assert.equal(tigers.safeAt(B.at(0).x, B.at(0).z), true, '꼭대기도');
  tigers.setFestSafe(null); assert.equal(tigers.huntable(p.x, p.z), false, '409 A: 꺼도 호랑이 땅 아님');
  { // (#698 review: walked toward the round's middle from outside -- stopped at its edge, never in)
    tigers.setFestSafe(B.safe); const S = B.safe; const t0 = Date.parse('2026-12-20T12:00:00+09:00'); tigers.warm();
    const ids = tigers.state().map((g) => g.id); const g = tigers.state()[0]; void ids;
    let inside = false; for (let k = 0; k < 600; k += 1) { tigers.tick(t0 + k * 100, [{ token: 'x', x: S.x, z: S.z, t: t0 + k * 100 }]); for (const tg of tigers.state()) if (tg.placed && Math.hypot(tg.x - S.x, tg.z - S.z) < S.r - 1) inside = true; }
    assert.equal(inside, false, '호랑이가 안전 구역 안으로 안 들어옴'); void g;
  }
});

test('행사 언덕 서버: 스위치 꺼져 있으면 안 나옴, 켜면 크리스마스 · 겨울방학에만', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'fest-hill-')); rmAtExit(dir);
  const server = await boot(t, dir); const { req } = server; const a = await server.enter(await server.issue('언덕손님'));
  const hill = async (iso) => { await req('/api/test/festival/clock', null, { at: Date.parse(`${iso}T12:00:00+09:00`) }); return (await req('/api/island/festival', a)).data.hill; };
  assert.equal(await hill('2026-12-20'), false, '310: 켜기 전');
  const snowLine = async () => ((await req('/api/island/festival', a)).data.festival?.tasks || []).some((x) => x.id === 'snowman');
  assert.equal(await snowLine(), false, '깊은 점검 12-21 #5: 언덕이 꺼져 있으면 눈사람 줄 없음');
  assert.equal((await req('/api/admin/switches', server.admin)).data.switches.festHill, false);
  assert.equal((await req('/api/admin/switches', server.admin, { festHill: true })).data.switches.festHill, true);
  assert.equal(await hill('2026-12-20'), true, '크리스마스'); assert.equal(await snowLine(), true, '언덕이 켜지면 눈사람 줄'); assert.equal(await hill('2027-01-20'), true, '겨울방학'); assert.equal(await hill('2026-11-05'), false, '다른 행사 · 없는 날');
});

test('415 B 언덕 켬 알림: 처음 열린 때부터 3일, notice 하나', () => {
  const { hillNotice } = require('../lib/point-events');
  assert.equal(hillNotice(null), null, '열린 적 없으면 없음');
  const at = Date.parse('2026-12-18T05:00:00+09:00'); const e = hillNotice(at);
  assert.equal(e.notice, true); assert.equal(e.id, 'fest_hill_open'); assert.equal(e.rewardPoints, 0);
  assert.equal(Date.parse(e.endAt) - Date.parse(e.startAt), 3 * 86400000);
});

test('행사 언덕 2부 큰 눈밭: 썰매 길 옆, 걷는 길에서 들어가기 쉽고, 나무 · 바위 없음 · 켜져 있을 때만 서버가 굴리기 받아 줌', async (t) => {
  const F = X.bigFieldAt(); const B = X.BIG();
  for (const [a, b] of [[0, 0], [F.w / 2, F.d / 2], [-F.w / 2, F.d / 2], [F.w / 2, -F.d / 2], [-F.w / 2, -F.d / 2]]) { const x = F.x + Math.sin(F.yaw) * a + Math.cos(F.yaw) * b; const z = F.z + Math.cos(F.yaw) * a - Math.sin(F.yaw) * b; assert.ok(T.walkable(x, z), '설 수 있는 땅'); assert.ok(!X.onBig(x, z, 0.5), '썰매 길과 안 겹침'); }
  assert.deepEqual(T.natureSolids().filter((o) => X.inBigField(o.x, o.z, (o.r || 0) + 0.3)), [], '나무 · 바위 없음');
  assert.ok(T.walkDist(F.x, F.z) < 15, '걷는 길 가까이'); void B;
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'fest-field-')); rmAtExit(dir);
  const server = await boot(t, dir); const { req } = server; const a = await server.enter(await server.issue('눈밭손님'));
  await req('/api/test/festival/clock', null, { at: Date.parse('2026-12-20T12:00:00+09:00') });
  assert.equal((await req('/api/plaza/state', a, { x: F.x, z: F.z, yaw: 0, moving: false })).status, 200);
  const roll = () => req('/api/island/festival/snowman', a, { step: 'roll' });
  assert.equal((await roll()).data.error, 'TOO_FAR', '꺼져 있으면 큰 눈밭 아님');
  await req('/api/admin/switches', server.admin, { festHill: true });
  const r = await roll(); assert.equal(r.status, 200, JSON.stringify(r.data));
  /* (Codex 531~540 A2: three balls on the big field, then 「눈사람 꾸미기」 there too -- not 「눈밭에서 꾸며 주세요」) */
  const P = [3.3, -2.5, 3.3]; const at = (u) => req('/api/plaza/state', a, { x: F.x + Math.sin(F.yaw) * u, z: F.z + Math.cos(F.yaw) * u, yaw: 0, moving: false });
  const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
  for (let k = 0; k < 3; k += 1) { if (k) { await wait(1100); assert.equal((await roll()).status, 200); } await wait(800); await at(P[k]); await wait(900); const d = await req('/api/island/festival/snowman', a, { step: 'drop' }); assert.equal(d.status, 200, JSON.stringify(d.data)); }
  const two = await Promise.all([0, 1].map(() => req('/api/island/festival/snowman', a, { step: 'finish', parts: { carrot: 1, coal: 2 } }))); const fin = two.find((x) => x.status === 200); assert.ok(fin, JSON.stringify(two.map((x) => x.data)));
  const field = (await req('/api/island/festival', a)).data.snowmen || []; assert.equal(field.filter((s) => s.mine).length, 1, `네온 P2-b: 두 탭 동시 꾸미기도 눈밭엔 한 번 ${JSON.stringify(field)}`);
  /* (Codex 541~550 B5: finished, its field save failed -- the next look at the festival puts it up, once) */
  await req('/api/test/festival/clock', null, { at: Date.parse('2026-12-21T12:00:00+09:00') }); await at(0); await wait(600);
  assert.equal((await roll()).status, 200);
  for (let k = 0; k < 3; k += 1) { if (k) { await wait(1100); assert.equal((await roll()).status, 200); } await wait(800); await at(P[k]); await wait(900); assert.equal((await req('/api/island/festival/snowman', a, { step: 'drop' })).status, 200); }
  await req('/api/test/festival/snowfail', null, {}); assert.equal((await req('/api/island/festival/snowman', a, { step: 'finish', parts: { carrot: 1 } })).status, 500, '저장 실패');
  const back = (await req('/api/island/festival', a)).data.snowmen || []; assert.equal(back.filter((s) => s.mine).length, 1, `다시 볼 때 세워짐 ${JSON.stringify(back)}`);
  assert.equal(((await req('/api/island/festival', a)).data.snowmen || []).filter((s) => s.mine).length, 1, '한 번만');
});

test('#700 검토: 첫 눈덩이 내려놓은 자리(at0)를 서버가 기억, 다음 공에도 그대로', () => {
  const F = require('../lib/island-festival.js'); const fest = { tasks: { snowman: { perDay: 1 } } }; const ms = Date.parse('2026-12-20T12:00:00+09:00');
  let doc = F.rollStart(fest, {}, ms, 0, { x: 1, z: 1 }).doc; doc = F.rollEnd(doc, 60000, { x: 9, z: 1 }).doc; assert.deepEqual(doc.snow.at0, { x: 9, z: 1 });
  doc = F.rollStart(fest, doc, ms, 70000, { x: 20, z: 1 }).doc; doc = F.rollEnd(doc, 130000, { x: 30, z: 1 }).doc; assert.deepEqual(doc.snow.at0, { x: 9, z: 1 }); assert.equal(doc.snow.balls.length, 2);
});
