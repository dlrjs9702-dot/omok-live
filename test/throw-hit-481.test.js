'use strict';
// 1.10.481 던지고 맞히기 공통 부품 (결정 229 A): the path off a wall (Rapier's ray and the circles agree), what it touched after how
// many bounces, and the server's look at a page's path (start by the thrower, length, bounces).
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path'); const fs = require('node:fs'); const os = require('node:os');
const { pathToFileURL } = require('node:url');
const T = require('../public/plaza/throw-hit.js');

const loadWalk = async () => { const tmp = path.join(os.tmpdir(), `rapier-walk-481-${process.pid}.mjs`); fs.copyFileSync(path.join(__dirname, '..', 'public', 'plaza', 'rapier-walk.js'), tmp); try { return await import(pathToFileURL(tmp).href); } finally { fs.rmSync(tmp, { force: true }); } };

test('481 던지고 맞히기: a bounce off a wall, hits in order, the server check', async () => {
  const wall = { x: 0, z: 10, r: 2 }; const gone = { x: 0, z: 4, r: 1, off: true };
  const circles = T.castCircles([wall, gone], (o) => !o.off);
  const a = T.fly({ x: 0, z: 0 }, 0, 'shield', circles);
  assert.equal(a.bounces >= 1, true, 'bounced off the circle (the off one passed through)');
  assert.ok(Math.abs(a.path[1].z - 8) < 0.1, `met it at its near side: ${a.path[1].z}`);
  assert.ok(a.path[2].z < a.path[1].z, 'and came back');
  assert.ok(Math.abs(T.lengthOf(a.path) - T.KINDS.shield.range) < 0.2, 'its whole range');

  const { createRapierWalk } = await loadWalk();
  const w = await createRapierWalk({ load: () => import('@dimforge/rapier3d-compat'), radius: 0.45, solids: [wall, gone], blocks: (o) => !o.off });
  const r = T.fly({ x: 0, z: 0 }, 0, 'shield', (x, z, dx, dz, max) => w.castWall(x, 1.1, z, dx, dz, max));
  assert.ok(Math.abs(r.path[1].z - a.path[1].z) < 0.15, `Rapier's ray meets the same wall: ${r.path[1].z}`);
  assert.equal(r.bounces, a.bounces);
  w.free();

  const targets = [{ id: 'far', x: 0, z: 2, r: 0.4 }, { id: 'out', x: 5, z: 5, r: 0.4 }];
  const h = T.hits(a.path, targets, 'shield');
  assert.deepEqual(h.map((o) => [o.id, o.after]), [['far', 0]], 'touched on the way out, before any bounce; the other never');
  const back = T.hits([{ x: 0, z: 0 }, { x: 0, z: 8 }, { x: 0, z: 1 }], [{ id: 'b', x: 0.2, z: 3 }], 'shield');
  assert.equal(back[0].after, 0, 'the first touch counts (on the way out)');
  const onlyBack = T.hits([{ x: 0, z: 0 }, { x: 3, z: 8 }, { x: 6, z: 1 }], [{ id: 'b', x: 5.6, z: 2 }], 'shield');
  assert.equal(onlyBack[0].after, 1, 'met only after the bounce');

  assert.equal(T.check(a.path, 'shield', { x: 0.5, z: 0 }), null);
  assert.equal(T.check(a.path, 'shield', { x: 9, z: 0 }), 'TOO_FAR');
  assert.equal(T.check([{ x: 0, z: 0 }, { x: 0, z: 40 }], 'shield', { x: 0, z: 0 }), 'TOO_LONG');
  assert.equal(T.check([{ x: 0, z: 0 }, { x: 0, z: 1 }, { x: 0, z: 2 }, { x: 0, z: 3 }, { x: 0, z: 4 }, { x: 0, z: 5 }], 'shield', { x: 0, z: 0 }), 'BAD_PATH', 'more bounces than the kind has');
  assert.equal(T.check([{ x: 0, z: 0 }, { x: NaN, z: 1 }], 'shield', { x: 0, z: 0 }), 'BAD_PATH');
  assert.equal(T.check(a.path, 'rock', { x: 0, z: 0 }), 'BAD_KIND');
});

test('481 캡틴 방패 이야기: caught only, the big fish and its ease, the trial after a bounce (293 A: any time)', () => {
  const Q = require('../lib/island-quests.js'); const Items = require('../lib/island-items.js');
  const id = 'cap_shield'; const at = Q.STORIES[id].at; const NIGHT = Date.parse('2026-12-08T13:00:00Z'); const DAY = Date.parse('2026-12-08T03:00:00Z');
  let doc = Q.talk({}, id, [], at, DAY, true).doc; assert.equal(doc[id].taken, true);
  const tin = (n, bought) => ({ entryId: bought ? 'tb' : 't', itemId: 'ore_tin', qty: n, meta: bought ? { bought: true } : null });
  const gem = { entryId: 'g', itemId: 'gem_sapphire', qty: 1, meta: null };
  assert.equal(Q.progress(id, doc[id], [tin(6, true), gem]).ready, false, 'bought tin never counts');
  assert.equal(Q.progress(id, doc[id], [tin(4, false), tin(6, true), gem]).count, 5);
  const bag1 = [tin(6, false), tin(6, true), gem]; const r1 = Q.talk(doc, id, bag1, at, DAY);
  assert.deepEqual(r1.take, [{ itemId: 'ore_tin', qty: 6, caught: true }, { itemId: 'gem_sapphire', qty: 1, caught: true }]);
  assert.equal(Items.takeFromBag(bag1, 'ore_tin', 6, false, true).find((e) => e.itemId === 'ore_tin').meta?.bought, true, 'the bought six stay');
  doc = r1.doc; assert.equal(doc[id].step, 1);
  const fish = (cm) => ({ entryId: `f${cm}`, itemId: 'fish_golden_carp', qty: 1, meta: { sizes: [cm] } });
  assert.equal(Q.progress(id, doc[id], [fish(88), fish(70)]).ready, false, '88 cm: short of 95');
  for (let k = 0; k < Q.BIG_TRIES; k += 1) doc = Q.note(doc, 'fish:golden_carp') || doc;
  assert.equal(doc[id].tries, Q.BIG_TRIES); assert.equal(Q.progress(id, doc[id], [fish(88), fish(70)]).ready, true, 'ten tries: 85 cm will do');
  const big = [fish(70), fish(88), fish(110)]; const r2 = Q.talk(doc, id, big, at, DAY);
  assert.deepEqual(r2.take, { itemId: 'fish_golden_carp', qty: 1, minCm: 85, caught: true });
  const left = Items.takeFromBag(big, 'fish_golden_carp', 1, false, true, 85).flatMap((e) => e.meta.sizes); assert.deepEqual(left.sort(), [110, 70].sort(), 'the smallest big enough went (88)');
  doc = r2.doc; assert.equal(Q.note(doc, 'minigame:whack', { qty: Q.WHACK_NEED, level: 'easy' }), null, '네온: easy not enough'); doc = Q.note(doc, 'minigame:whack', { qty: Q.WHACK_NEED, level: 'normal' }) || doc; doc = Q.talk(doc, id, [], at, DAY).doc; assert.equal(doc[id].step, 3);
  doc = Q.note(doc, 'tiger_chase') || doc; doc = Q.talk(doc, id, [], at, DAY).doc; assert.equal(doc[id].step, 4);
  const st = Q.STORIES[id].steps[4].spot; const me = { x: st.x, z: st.z };
  const [t0, t1] = Q.TARGETS;
  const via = (t) => [{ x: me.x, z: me.z }, { x: t.x, z: t.z + 5 }, { x: t.x, z: t.z - 1 }]; /* (out, off a wall behind it, back through it) */
  assert.notEqual(Q.trialThrow(doc, id, via(t0), me, DAY).error, 'NOT_NIGHT', '293 A: the trial any time');
  assert.equal(Q.trialThrow(doc, id, [{ x: me.x, z: me.z }, { x: t0.x, z: t0.z }], me, NIGHT).hit.length, 0, 'straight at it: no bounce, no count');
  let r = Q.trialThrow(doc, id, via(t0), me, NIGHT); assert.deepEqual(r.hit, ['t0']); doc = r.doc;
  r = Q.trialThrow(doc, id, via(t0), me, NIGHT); assert.equal(r.doc[id].count, 1, 'the same one again: still one');
  r = Q.trialThrow(doc, id, via(t1), me, NIGHT); doc = r.doc; r = Q.trialThrow(doc, id, via(Q.TARGETS[2]), me, NIGHT); assert.equal(r.done, true); doc = r.doc;
  assert.equal(Q.trialThrow(doc, id, via(t0), { x: me.x + 40, z: me.z }, NIGHT).error, 'VISIT_DONE');
  assert.deepEqual(Q.abilitiesOf(doc), []); const fin = Q.talk(doc, id, [], at, DAY); assert.equal(fin.done, true); assert.deepEqual(Q.abilitiesOf(fin.doc), ['shield']);
});

// 변신 1차 PR1 시나모롤 (notes ability-quests-20261207): 우산버섯 6 · 옥 3 (caught only), 비트 탭, then 3 s aloft on the stage --
// the server's place, never longer than a float, the ability 'float' at the end
test('시나모롤 귀 날기 이야기: 직접 구한 것만, 비트 탭, 무대에서 3초 떠 있기 → float', () => {
  const Q = require('../lib/island-quests.js'); const id = 'cin_float'; const S = Q.STORIES[id]; const at = S.at; const DAY = Date.parse('2026-12-11T03:00:00Z');
  assert.deepEqual([S.ability, S.transform, S.post, S.steps.map((s) => s.kind)], ['float', 'cinnamoroll', 'gate', ['give', 'give', 'minigame', 'trial_hover']]);
  let doc = Q.talk({}, id, [], at, DAY, true).doc;
  const bag = (item, n, bought) => ({ entryId: `${item}${bought ? 'b' : ''}`, itemId: item, qty: n, meta: bought ? { bought: true } : null });
  assert.equal(Q.progress(id, doc[id], [bag('mushroom_parasol', 6, true)]).ready, false, '산 우산버섯은 안 셈');
  doc = Q.talk(doc, id, [bag('mushroom_parasol', 6, false)], at, DAY).doc; assert.equal(doc[id].step, 1);
  doc = Q.talk(doc, id, [bag('ore_jade', 3, false)], at, DAY).doc; assert.equal(doc[id].step, 2);
  assert.equal(Q.note(doc, 'minigame:rhythm', { qty: Q.RHYTHM_NEED - 1, level: 'easy' }), null); doc = Q.note(doc, 'minigame:rhythm', { qty: Q.RHYTHM_NEED, level: 'easy' }) || doc;
  doc = Q.talk(doc, id, [], at, DAY).doc; assert.equal(doc[id].step, 3);
  const spot = S.steps[3].spot; const on = { x: spot.x, z: spot.z };
  assert.equal(Q.trialHover(doc, id, 3500, { x: spot.x + 20, z: spot.z }, DAY).error, 'TOO_FAR');
  assert.equal(Q.trialHover(doc, id, 2500, on, DAY).error, 'TOO_SHORT');
  assert.equal(Q.trialHover(doc, id, Q.FLOAT_MS + 1000, on, DAY).error, 'BAD_HOVER', '떠 있는 시간보다 길면 거짓');
  assert.equal(Q.trialHover(doc, id, 'x', on, DAY).error, 'BAD_HOVER');
  const r = Q.trialHover(doc, id, 3600, on, DAY); assert.equal(r.done, true); doc = r.doc;
  assert.equal(Q.trackOf(id, doc[id], []).ready, true); assert.equal(Q.trialHover(doc, id, 3600, on, DAY).error, 'VISIT_DONE', '두 번째는 아무것도 안 함');
  doc = Q.talk(doc, id, [], at, DAY).doc; assert.equal(doc[id].done, true); assert.ok(Q.abilitiesOf(doc).includes('float'));
});

// 변신 1차 PR2 배트맨 (결정 304 · 305): 흑요석 3 · 석탄 10 → 큰 대왕오징어 → 검은 깃털(tiger_fetch) → 밤 구치소 앞 달빛석(give_at) →
// 배트모빌 한 바퀴(lapCheck: 차례, 시간, 차보다 빠르면 거절)
test('배트맨 배트모빌 이야기: 다섯 단계, 밤의 구치소 앞, 한 바퀴 판정', () => {
  const Q = require('../lib/island-quests.js'); const id = 'bat_car'; const S = Q.STORIES[id]; const at = S.at;
  const DAY = Date.parse('2026-12-11T03:00:00Z'); const NIGHT = Date.parse('2026-12-11T13:00:00Z'); /* (서울 12시 · 22시) */
  assert.deepEqual([S.ability, S.transform, S.steps.map((s) => s.kind)], ['car', 'batman', ['give', 'give_big', 'tiger_fetch', 'give_at', 'trial_lap']]);
  const bag = (item, n, meta = null) => ({ entryId: `${item}${n}`, itemId: item, qty: n, meta });
  let doc = Q.talk({}, id, [], at, DAY, true).doc;
  doc = Q.talk(doc, id, [bag('ore_obsidian', 3), bag('ore_coal', 10)], at, DAY).doc; assert.equal(doc[id].step, 1);
  assert.equal(Q.progress(id, doc[id], [bag('fish_giant_squid', 1, { sizes: [290] })]).ready, false, '300 아래');
  doc = Q.talk(doc, id, [bag('fish_giant_squid', 1, { sizes: [320] })], at, DAY).doc; assert.equal(doc[id].step, 2);
  assert.ok(Q.stepOf(doc, id, 'tiger_fetch', DAY)); assert.equal(Q.trackOf(id, doc[id], []).fetch.spot, Q.FEATHER);
  doc = Q.note(doc, 'tiger_fetch') || doc; doc = Q.talk(doc, id, [], at, DAY).doc; assert.equal(doc[id].step, 3);
  const Y = Q.JAIL_YARD; const moon = [bag('gem_moonstone', 1)];
  assert.equal(Q.note(doc, 'at', { x: Y.x, z: Y.z, now: DAY, bag: moon }), null, '낮에는 안 셈');
  assert.equal(Q.progress(id, doc[id], moon).ready, false, '가 보기 전엔 안 됨');
  assert.equal(Q.note(doc, 'at', { x: Y.x, z: Y.z, now: NIGHT, bag: [] }), null, '달빛석 없이 가면 안 셈 (검토 P3)');
  doc = Q.note(doc, 'at', { x: Y.x, z: Y.z, now: NIGHT, bag: moon }) || doc; assert.equal(Q.progress(id, doc[id], moon).ready, true);
  assert.equal(Q.progress(id, doc[id], [bag('gem_moonstone', 1, { bought: true })]).ready, false, '산 달빛석은 안 됨');
  const r4 = Q.talk(doc, id, moon, at, DAY); assert.deepEqual(r4.take, [{ itemId: 'gem_moonstone', qty: 1, caught: true }]); doc = r4.doc; assert.equal(doc[id].step, 4);
  const step = Q.stepOf(doc, id, 'trial_lap', DAY); const P = step.points; const t0 = 1e6;
  let run = { at: t0, next: 1, last: { x: P[0].x, z: P[0].z, t: t0 } };
  assert.equal(Q.lapCheck(run, step, P[1], t0 + 1000).error, 'LAP_FAST', '1초에 240 m');
  const go = (to, t) => Q.lapCheck(run, step, to, t);
  run = go(P[1], t0 + 14000); assert.equal(run.next, 2); run = go(P[2], t0 + 32000); assert.equal(run.next, 3);
  assert.equal(go(P[3], t0 + Q.LAP_MS + 1).error, 'LAP_LATE'); assert.equal(go(P[3], t0 + 38000).done, true);
  run = { at: t0, next: 1, last: { x: P[0].x, z: P[0].z, t: t0 } }; assert.equal(go(P[2], t0 + 20000).next, 1, '기차역 먼저');
  run = { at: t0, next: 1, last: { x: P[0].x, z: P[0].z, t: t0 } }; run = go(P[0], t0 + 28000); /* (검토 P2: 28 s standing, then the points at once) */
  assert.equal(go(P[1], t0 + 28200).error, 'LAP_FAST', '서 있던 시간을 모아 한 번에 못 감');
  doc = Q.note(doc, 'trial_lap') || doc; doc = Q.talk(doc, id, [], at, DAY).doc; assert.equal(doc[id].done, true); assert.ok(Q.abilitiesOf(doc).includes('car'));
});

test('결정 304 tiger_fetch: 깃털 든 사람은 멀리서도 둘이 쫓고, 25초가 지나도 포기하지 않음', () => {
  const T = require('../public/plaza/island-terrain.js'); const P = require('../public/plaza/isle2-props.js'); const Tg = require('../lib/island-tigers.js'); const Q = require('../lib/island-quests.js');
  const sim = Tg.createTigers({ T, P, rand: () => 0.5 }); sim.setOn(true); sim.warm(); const F = Q.FEATHER;
  const now0 = Date.parse('2026-12-11T03:00:00Z'); sim.tick(now0, []);
  const far = sim.state().map((t) => Math.hypot(t.x - F.x, t.z - F.z)); assert.ok(far.some((d) => d > 30), '깃털에서 먼 호랑이가 있음');
  const me = { token: 'me', x: F.x, z: F.z, fetch: ['ure', 'angae'] };
  for (let k = 1; k <= 300; k += 1) sim.tick(now0 + k * 100, [{ ...me, t: now0 + k * 100 }]); /* (30 s, standing at the feather) */
  const st = sim.state(); assert.ok(st.every((t) => t.target === 'me' || t.mode === 'cool' || t.mode === 'pounce' || t.mode === 'attack'), JSON.stringify(st.map((t) => [t.id, t.mode, t.target])));
  const other = Tg.createTigers({ T, P, rand: () => 0.5 }); other.setOn(true); other.warm(); other.tick(now0, []);
  for (let k = 1; k <= 50; k += 1) other.tick(now0 + k * 100, [{ token: 'x', x: F.x, z: F.z, t: now0 + k * 100 }]);
  assert.ok(other.state().some((t) => t.target !== 'x'), '깃털 없으면 먼 호랑이는 안 옴');
});

test('변신 1차 PR3 날기: 아이언맨 · 슈퍼맨 이야기, 날기 시험 검사 (높이 · 속도 · 시간)', () => {
  const Q = require('../lib/island-quests.js'); const TT = require('../public/plaza/island-terrain.js');
  const iron = Q.STORIES.iron_fly; const sup = Q.STORIES.super_fly;
  assert.deepEqual(iron.steps.map((s) => s.kind), ['give', 'minigame', 'give_big', 'give_at', 'tiger_fetch', 'trial_reach']);
  assert.deepEqual(sup.steps.map((s) => s.kind), ['give', 'give_big', 'minigame', 'tiger_near', 'give_at', 'trial_soar']);
  assert.ok(Q.FLY_SPEED < Q.CAR_SPEED, '날기는 배트모빌보다 느림 (결정 305)'); assert.equal(Q.FLY_MAX, 12);
  for (const p of [Q.ENGINE, Q.MALL_FRONT, Q.QUARRY_TOP, Q.LOOKOUT, Q.BEACH, Q.PLAZA_NIGHT]) assert.ok(TT.walkable(p.x, p.z), JSON.stringify(p));
  assert.ok(TT.dalmaru.newIsleCoast(Q.ENGINE.x, Q.ENGINE.z) > 4, '엔진 부품은 울타리 안');
  const reach = iron.steps[5]; const t0 = 1e6; const at = (x, z, fly) => ({ x, z, fly });
  let run = { at: t0, last: { x: reach.from.x, z: reach.from.z, t: t0 } };
  assert.equal(Q.flightCheck(run, reach, at(reach.from.x, reach.from.z - 5, 0), t0 + 1000).error, 'FLY_TOUCHED', '땅에 닿으면 끝');
  assert.equal(Q.flightCheck(run, reach, at(reach.to.x, reach.to.z, 5), t0 + 500).error, 'FLY_FAST', '순간이동 안 됨');
  const d = Math.hypot(reach.to.x - reach.from.x, reach.to.z - reach.from.z); const n = Math.ceil(d / 10);
  for (let k = 1; k <= n && !run.done; k += 1) { const f = k / n; run = Q.flightCheck(run, reach, at(reach.from.x + (reach.to.x - reach.from.x) * f, reach.from.z + (reach.to.z - reach.from.z) * f, 6), t0 + k * 1000); assert.ok(!run.error, run.error); }
  assert.equal(run.done, true, '채석장까지 날아서 도착');
  run = { at: t0, last: { x: reach.from.x, z: reach.from.z, t: t0 } }; assert.equal(Q.flightCheck(run, reach, at(reach.from.x, reach.from.z, 6), t0 + reach.ms + 1).error, 'FLY_LATE');
  const soar = sup.steps[5]; const B = soar.spot; run = { at: t0, last: { x: B.x, z: B.z, t: t0 } };
  for (let k = 1; k <= 25; k += 1) { run = Q.flightCheck(run, soar, at(B.x, B.z, k === 10 ? 6 : 9), t0 + k * 1000); if (run.done) break; assert.ok(!run.error, run.error); }
  assert.equal(run.done, undefined, '중간에 8 m 아래로 내려오면 처음부터'); for (let k = 26; k <= 32; k += 1) run = run.done ? run : Q.flightCheck(run, soar, at(B.x, B.z, 9), t0 + k * 1000);
  assert.equal(run.done, true, '8 m 위 20초');
  const both = { bat_car: { step: 2, taken: true, count: 0, v: 2 }, iron_fly: { step: 4, taken: true, count: 0, v: 2 } }; /* (검토 P2: two stories at their tiger_fetch) */
  const one = Q.note(both, 'tiger_fetch', { only: 'iron_fly' }); assert.equal(one.iron_fly.count, 1); assert.equal(one.bat_car.count, 0, '엔진 부품이 깃털 단계를 채우지 않음');
});

test('501~510 검토: 내 자리 행동은 배트모빌이 맨 뒤 (P2), 바텐더 「흠…」은 방금 한 말을 안 덮음 (P3)', () => {
  const src = fs.readFileSync(path.join(__dirname, '../public/plaza/plaza-scene.js'), 'utf8');
  const order = JSON.parse(src.match(/const SELF_DOORS = (\[[^\]]*\])/)[1].replace(/'/g, '"'));
  assert.equal(order.at(-1), 'car:toggle', '배트모빌 한 바퀴가 남아도 방패 · 떠 있기 · 날기가 먼저');
  for (const k of ['shield:throw', 'float:up', 'fly:toggle']) assert.ok(order.indexOf(k) < order.indexOf('car:toggle'), k);
  assert.match(src, /if \(!\(b\.quietAt && b\.quietAt - now > 1000\)\) barSay\('흠…'\)/, '최근 2.5초 안에 한 말이 있으면 「흠…」 건너뜀');
});
