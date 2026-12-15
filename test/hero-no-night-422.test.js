'use strict';
// 사용자 결정 422 A (12-15): the four transform stories' night parts gone -- each night step keeps its place and gets a first part
// (pre) instead; players already on their way keep every step and every ability (old docs, as stored)
const test = require('node:test');
const assert = require('node:assert/strict');
const Q = require('../lib/island-quests.js');

const NIGHT_STEP = { bat_car: 3, iron_fly: 3, super_fly: 4, spider_web: 4 };
const DAY = Date.parse('2026-12-15T03:00:00Z'); /* (서울 정오) */
const bag = (item, n) => ({ entryId: `${item}${n}`, itemId: item, qty: n, meta: null });

test('422 A: 네 이야기 단계 수 · 순서 그대로, 밤 조건 없음, 밤 단계마다 앞 부분 하나', () => {
  for (const [id, k] of Object.entries(NIGHT_STEP)) {
    const S = Q.STORIES[id];
    assert.equal(S.steps.length, { bat_car: 5, iron_fly: 6, super_fly: 6, spider_web: 5 }[id], id);
    assert.ok(S.steps.every((s) => !s.night), `${id}: night gone`);
    assert.ok(S.steps[k].pre, `${id}: step ${k} has its first part`);
    assert.ok(S.steps.every((s) => !/밤 ?20|20~5|밤에/.test(`${s.ask} ${s.label}`)), `${id}: no night in its words`);
  }
});

test('422 A 옛 문서: (a) 끝낸 이야기 그대로 · (b) 밤 단계 전 그대로 · (d) 지난 사람 그대로', () => {
  for (const [id, k] of Object.entries(NIGHT_STEP)) {
    const done = { [id]: { step: Q.STORIES[id].steps.length - 1, taken: true, count: 1, done: true, v: 2 } };
    assert.equal(Q.trackOf(id, done[id], []), null, `${id} (a): nothing to do`); assert.equal(Q.note(done, 'tiger_near'), null);
    assert.equal(Q.talk(done, id, [], Q.STORIES[id].at, DAY).done, true, `${id} (a): still done -- the ability stays`);
    const before = { [id]: { step: k - 1, taken: true, count: 0, done: false, v: 2 } };
    assert.equal(Q.liveStep(Q.STORIES[id], before[id]), Q.STORIES[id].steps[k - 1], `${id} (b): the step before as it was`);
    const past = { [id]: { step: k + 1, taken: true, count: 0, done: false, v: 2 } };
    assert.equal(Q.liveStep(Q.STORIES[id], past[id]), Q.STORIES[id].steps[k + 1], `${id} (d): past it, as it was`);
  }
});

test('422 A 옛 문서 (c): 밤 단계에 있던 사람 -- 이미 밤 조건을 채웠으면 그대로, 아니면 앞 부분부터', () => {
  for (const [id, k] of Object.entries(NIGHT_STEP)) {
    const S = Q.STORIES[id]; const step = S.steps[k];
    const at = { [id]: { step: k, taken: true, count: 0, done: false, v: 2 } };
    assert.equal(Q.liveStep(S, at[id]).isPre, true, `${id} (c): its first part now`);
    assert.equal(Q.progress(id, at[id], []).ready, false, `${id} (c): not handed in yet`);
    const met = step.kind === 'give_at' ? { [id]: { ...at[id], run: { seen: true } } } : { [id]: { ...at[id], count: 1 } };
    assert.equal(Q.liveStep(S, met[id]), step, `${id} (c): the old night part met -- it stays counted`);
    if (step.kind === 'give_at') { const items = step.items.map((o) => bag(o.item, o.need)); const r = Q.talk(met, id, items, S.at, DAY); assert.equal(r.doc[id].step, k + 1, `${id} (c): handed in at once`); }
    else assert.equal(Q.progress(id, met[id], []).ready, true, `${id} (c): its run already done`);
  }
});

test('422 A 앞 부분: 안개 몰래(배트맨) · 은실 하나 더(스파이더맨) -- 서버가 센 것 하나로 끝, 다음은 원래 단계', () => {
  { const id = 'bat_car'; let doc = { [id]: { step: 3, taken: true, count: 0, done: false, v: 2 } };
    assert.equal(Q.stepOf(doc, id, 'give_at', DAY), null); assert.equal(Q.stepOf(doc, id, 'tiger_near', DAY).tiger, 'angae');
    assert.equal(Q.note(doc, 'tiger_near', { only: 'super_fly' }), null, '다른 이야기 몫은 안 셈');
    doc = Q.note(doc, 'tiger_near', { only: id }); assert.deepEqual(doc[id].run, { pre: true }); assert.equal(Q.stepOf(doc, id, 'give_at', DAY).spot, Q.JAIL_YARD);
    const moon = [bag('gem_moonstone', 1)]; doc = Q.note(doc, 'at', { x: Q.JAIL_YARD.x, z: Q.JAIL_YARD.z, now: DAY, bag: moon }); assert.equal(doc[id].run.seen, true, '낮에 구치소 앞'); }
  { const id = 'spider_web'; let doc = { [id]: { step: 4, taken: true, count: 0, done: false, v: 2 } };
    assert.equal(Q.stepOf(doc, id, 'trial_reach', DAY), null, '은실 먼저'); const f = Q.stepOf(doc, id, 'tiger_fetch', DAY); assert.deepEqual(f.spot, Q.SILK); assert.deepEqual(f.tigers, ['ure']);
    assert.deepEqual(Q.trackOf(id, doc[id], []).fetch.spot, Q.SILK, '화면에 은실 자리');
    doc = Q.note(doc, 'tiger_fetch', { only: id }); assert.ok(Q.stepOf(doc, id, 'trial_reach', DAY), '그다음 가로등 길 (낮에도)'); assert.ok(Q.trackOf(id, doc[id], []).flight); }
});

test('422 A 찾기: 불씨 돌은 계정마다 세 곳 중 한 곳, 그 자리에서만 · 별 조각 셋은 우레에게 잡히면 잃음', () => {
  const ember = Q.STORIES.iron_fly.steps[3].pre; const where = new Set();
  for (let n = 0; n < 40; n += 1) where.add(Q.findSpots(ember, `acct${n}`)[0].k);
  assert.equal(where.size, 3, '세 곳 모두 쓰임'); assert.deepEqual(Q.findSpots(ember, 'acct7'), Q.findSpots(ember, 'acct7'), '같은 계정 같은 곳');
  { const id = 'iron_fly'; const who = 'acct7'; let doc = { [id]: { step: 3, taken: true, count: 0, done: false, v: 2 } };
    const mine = Q.findSpots(ember, who)[0]; const other = Q.EMBER_SPOTS.find((o, k) => k !== mine.k);
    const t = Q.trackOf(id, doc[id], [], who); assert.deepEqual(t.find.spots, [{ x: mine.x, z: mine.z }]); assert.deepEqual(t.to, { x: mine.x, z: mine.z });
    assert.equal(Q.note(doc, 'at', { x: other.x, z: other.z, who }), null, '남의 자리는 안 셈');
    doc = Q.note(doc, 'at', { x: mine.x + 1, z: mine.z, who }); assert.deepEqual(doc[id].run, { pre: true });
    assert.equal(Q.liveStep(Q.STORIES[id], doc[id]).spot, Q.PLAZA_NIGHT, '그다음 대청마당 루비 (낮에도)'); }
  { const id = 'super_fly'; const who = 'acct3'; const pre = Q.STORIES[id].steps[4].pre; let doc = { [id]: { step: 4, taken: true, count: 0, done: false, v: 2 } };
    const three = Q.findSpots(pre, who); assert.equal(three.length, 3); assert.equal(new Set(three.map((o) => o.k)).size, 3);
    doc = Q.note(doc, 'at', { x: three[0].x, z: three[0].z, who }); doc = Q.note(doc, 'at', { x: three[1].x, z: three[1].z, who });
    assert.equal(Q.progress(id, doc[id], []).count, 2); assert.equal(Q.trackOf(id, doc[id], [], who).find.spots.length, 1);
    assert.equal(Q.findLose(doc, 'angae'), null, '안개는 상관없음'); doc = Q.findLose(doc, 'ure'); assert.deepEqual(doc[id].run, { found: [] }, '우레에게 잡히면 잃음');
    for (const o of three) doc = Q.note(doc, 'at', { x: o.x, z: o.z, who }) || doc; assert.deepEqual(doc[id].run, { pre: true });
    assert.equal(Q.findLose(doc, 'ure'), null, '다 모은 뒤엔 안 잃음'); assert.deepEqual(Q.liveStep(Q.STORIES[id], doc[id]).spot, Q.LOOKOUT); }
});
