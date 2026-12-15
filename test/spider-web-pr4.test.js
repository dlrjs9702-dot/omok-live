'use strict';
// 변신 1차 PR4 스파이더맨: one of the insects is enough (give any); the web holds on 툇마루's lit street at night only; its trial is a reach that never touches down
const test = require('node:test');
const assert = require('node:assert/strict');
const Q = require('../lib/island-quests.js');

test('PR4 스파이더맨: 눈밑들이 하나 또는 철 벌레 · 가로등 길에서 거미줄(422 A 밤 없음) · 땅에 닿으면 실패', () => {
  const s = Q.STORIES.spider_web; assert.deepEqual(s.steps.map((x) => x.kind), ['give', 'give', 'give_big', 'tiger_fetch', 'trial_reach']);
  assert.deepEqual(s.steps[3].tigers, ['ure'], '은실 타래는 우레 하나'); assert.equal(s.steps[3].gate, Q.BRIDGE_GATE);
  const bag = (items) => items.map(([itemId, qty]) => ({ itemId, qty, meta: {} }));
  const st = { step: 1 };
  assert.equal(Q.progress('spider_web', st, bag([['insect_butterfly_swallowtail', 1]])).ready, false, '호랑나비는 둘');
  assert.equal(Q.progress('spider_web', st, bag([['insect_butterfly_swallowtail', 2]])).ready, true);
  assert.equal(Q.progress('spider_web', st, bag([['insect_snow_scorpionfly', 1]])).ready, true);
  const night = Date.UTC(2026, 11, 11, 13); const day = Date.UTC(2026, 11, 11, 3);
  assert.equal(Q.webAt(0, 239.3, night), true); assert.equal(Q.webAt(0, 239.3, day), true, '422 A: 낮에도 붙음'); assert.equal(Q.webAt(0, 200, night), false, '가로등 길 밖');
  const step = s.steps[4]; const run = { at: night, last: { x: Q.WEB_FROM.x, z: Q.WEB_FROM.z, t: night } };
  assert.equal(Q.flightCheck(run, step, { x: Q.WEB_FROM.x + 10, z: 239.3, fly: 2 }, night + 1000).error, undefined);
  assert.equal(Q.flightCheck(run, step, { x: Q.WEB_FROM.x + 10, z: 239.3, fly: 0 }, night + 1000).error, 'FLY_TOUCHED');
});
