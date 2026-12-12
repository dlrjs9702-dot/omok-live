'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../lib/point-events');

// 변신 5종 켜기 (결정 330 · 331, 12-12 총괄 A): the notice's moment is when all five switches are first on, kept once
test('변신 5종 알림: 다섯이 모두 켜진 첫 시각부터 3일, 껐다 켜도 그대로', () => {
  const all = Object.fromEntries(P.HERO_ABILITIES.map((id) => [id, true]));
  const t0 = Date.parse('2026-12-14T15:20:00+09:00');
  assert.equal(P.heroesOnAtNext(null, { ...all, web: false }, t0), null, '넷만 켜지면 아직');
  assert.equal(P.heroesOnAtNext(null, all, t0), t0, '다섯 모두 켜진 시각');
  assert.equal(P.heroesOnAtNext(t0, { ...all, car: false }, t0 + 5000), t0, '하나 꺼도 시각은 그대로');
  assert.equal(P.heroesOnAtNext(t0, all, t0 + 86400000), t0, '다시 켜도 처음 시각');
  const e = P.heroesNotice(t0);
  assert.equal(e.notice, true); assert.equal(e.rewardPoints, 0);
  assert.equal(Date.parse(e.startAt), t0); assert.equal(Date.parse(e.endAt) - t0, 3 * 86400000);
  assert.equal(P.eventStatus(e, t0 + 1000), P.eventStatus(e, t0 + 2 * 86400000), '3일 안은 같은 상태');
  assert.notEqual(P.eventStatus(e, t0 + 1000), P.eventStatus(e, t0 + 3 * 86400000 + 1000), '3일 뒤는 끝');
  assert.equal(P.heroesNotice(null), null);
});
