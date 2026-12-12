'use strict';
// 332 캡틴 방패 강화: a hit tiger stands still for 3 s (no step, no catch), then goes on; the shield's way home is one more leg, checked
const test = require('node:test');
const assert = require('node:assert/strict');
const T = require('../public/plaza/island-terrain.js'); require('../public/plaza/island-train.js');
const P = require('../public/plaza/isle2-props.js');
const Tg = require('../lib/island-tigers');
const H = require('../public/plaza/throw-hit.js');

test('332 호랑이: 방패에 맞으면 3초 그 자리, 잡지도 않음 → 3초 뒤 다시 움직임', () => {
  const g = Tg.createTigers({ T, P, rand: () => 0.5 }); g.warm(); const I = T.dalmaru.NEW_ISLE;
  const noon = Date.UTC(2026, 10, 20, 3, 30, 0); const s = P.SWAMPS[1]; g.place('ure', s[0] + 10, s[1], noon); g.place('angae', I.x + 300, I.z, noon);
  const who = [{ token: 'q', x: s[0] + 13, z: s[1] }]; for (let k = 0; k < 5; k += 1) g.tick(noon + k * 100, who);
  assert.equal(g.stun('ure', noon + 500, 3000), true);
  const at = g.state().find((t) => t.id === 'ure'); let caught = false;
  for (let k = 6; k < 35; k += 1) caught = g.tick(noon + k * 100, who).some((e) => e.type === 'catch') || caught;
  const still = g.state().find((t) => t.id === 'ure'); assert.equal(caught, false, '멈춘 동안 안 잡음'); assert.deepEqual([still.x, still.z], [at.x, at.z], '3초 그 자리');
  for (let k = 35; k < 70; k += 1) g.tick(noon + k * 100, who);
  const after = g.state().find((t) => t.id === 'ure'); assert.ok(Math.hypot(after.x - at.x, after.z - at.z) > 0.2, '3초 뒤 움직임');
  assert.equal(g.stun('nobody', noon, 3000), false);
});

test('332 방패 길: 끝까지 가면 손으로 돌아옴, 사람에 맞으면 멈춤, 돌아오는 길도 서버 확인', () => {
  const open = () => null; const from = { x: 0, z: 0 };
  const r = H.fly(from, 0, 'shield', open, from); assert.equal(r.back, 1); assert.equal(r.path.length, 3); assert.ok(Math.hypot(r.path[2].x, r.path[2].z) < 0.1, '손으로');
  assert.equal(H.check(r.path, 'shield', from, r.back), null); assert.equal(H.check(r.path, 'shield', from), 'TOO_LONG', 'back 없이는 돌아오는 길까지 28 m에 셈');
  const man = { x: 0, z: 6, r: 0.45 }; const cast = (x, z, dx, dz, max) => { const c = H.castCircles([man])(x, z, dx, dz, max); return c ? { ...c, stop: true } : null; };
  const hit = H.fly(from, 0, 'shield', cast, from); assert.equal(hit.back, null); assert.ok(hit.stop); assert.ok(Math.abs(hit.path.at(-1).z - (6 - 0.45)) < 0.1, '사람 앞에서 멈춤');
  assert.equal(H.check([from, { x: 0, z: 28 }, { x: 0, z: 60 }], 'shield', from, 1), 'TOO_LONG', '돌아오는 길도 28 m까지');
  const mid = H.pointAt(r.path, r.ms / 2, r.ms); assert.ok(Math.abs(mid.z - 28) < 0.2 && mid.i === 1, '반쯤이면 끝');
});
