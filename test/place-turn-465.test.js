'use strict';
// 1.10.465 Codex 452~460 #17 (결정 186): a held piece turns the way asked -- the wheel back undoes a notch, Q the other way from E
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const H = require('../public/plaza/island-home');
const Y = require('../public/plaza/island-yard');

test('465 가구 돌리기: 반대로 돌리면 제자리, Q와 E는 반대', () => {
  for (const fine of [false, true]) {
    assert.equal(Y.turnBy(Y.turnBy(1, fine, 1), fine, -1), 1, `마당 ${fine}`);
    const p = { id: 'x', rot: 2 }; assert.equal(H.turnBy({ ...p, rot: H.turnBy(p, fine, 1) }, fine, -1), 2, `집 안 ${fine}`);
  }
  assert.equal(Y.turnBy(0), 1, '기본은 앞 방향 그대로');
  const app = fs.readFileSync(path.join(__dirname, '../public/app.js'), 'utf8');
  assert.match(app, /onTurn: \(dir\) => placeTurn\(dir\)/); assert.match(app, /placeTurn\(event\.code === 'KeyQ' \? -1 : 1\)/);
  assert.match(fs.readFileSync(path.join(__dirname, '../public/plaza/plaza-scene.js'), 'utf8'), /placeAim\.onTurn\?\.\(Math\.sign\(event\.deltaY\)\)/, '휠 방향이 넘어감');
});
