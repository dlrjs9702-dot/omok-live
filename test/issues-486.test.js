'use strict';
// 1.10.486 사용자 문제 기록: the checks that read the source
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', 'public', f), 'utf8');

test('486 0a67c726: the 🔔 button in the top row with the others -- relative, not shifted by .islandChatTab top/left', () => {
  const css = read('styles.css');
  assert.match(css, /\.islandChatTab\{position:absolute;left:14px;top:14px;/, 'the base the shift came from');
  assert.match(css, /\.islandTopRow \.islandNewsTab\{position:relative;top:auto;left:auto\}/);
});

test('486 3a2e4dbf: the contest tent and the market stalls square to 대청마당 paving (a quarter turn each), 가락 before the tent', () => {
  const { PLACES: P } = require('../public/plaza/island-calendar.js');
  const square = (yaw) => Math.abs(Math.sin(2 * yaw)) < 1e-9;
  assert.ok(square(P.tent.yaw), `tent ${P.tent.yaw}`); assert.ok(square(P.keeper.yaw), `keeper ${P.keeper.yaw}`);
  for (const m of P.market) assert.ok(square(m.yaw), `${m.id} ${m.yaw}`);
  /* (the tent's front -Z turned by its yaw; 가락 2.3 m out of it, facing the same way) */
  assert.ok(Math.abs(P.keeper.x - (P.tent.x - Math.sin(P.tent.yaw) * 2.3)) < 0.01 && Math.abs(P.keeper.z - (P.tent.z - Math.cos(P.tent.yaw) * 2.3)) < 0.01, '가락 before the tent');
});