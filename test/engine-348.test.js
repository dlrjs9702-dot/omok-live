'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const M = require('../public/plaza/remote-motion.js');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

// 348 A 엔진 ①: a batmobile at 18 m/s drawn by a follower held to 12 fell behind and jumped; maxSpeed is set per mode.
test('엔진 ①: 따라가기 속도는 탈것마다(배트모빌 18), 12로 묶이면 뒤처짐', () => {
  const run = (cap) => { const f = M.createFollower({ maxSpeed: 12 }); f.maxSpeed = cap; let lag = 0; for (let i = 0; i <= 60; i += 1) { const x = i * 18 / 60; f.step({ x, z: 0 }, 1 / 60); lag = Math.max(lag, Math.abs(f.x - x)); } return lag; };
  assert.ok(run(12) > 0.05, 'held to 12, a car at 18 slides behind');
  assert.ok(run(18) < 0.02, 'at 18 it keeps up');
  const s = read('public/plaza/plaza-scene.js');
  assert.match(s, /f\.maxSpeed = o\.bike === 'bat' \? 20 : o\.web \? 22 : o\.fly \? 16 : o\.look\?\.transform === 'captainamerica' \? 18 : 12;/); /* (432: 아이언맨 16) */
  assert.match(s, /const trainNow = \(\) => viewNow\(\) \+ trainShift;/, 'the train on the eased clock');
  assert.match(s, /if \(flight\.on && id !== 'fly:toggle'\) return;/, 'flying: only landing');
  assert.match(s, /if \(gather \|\| flight\.on\) return false;/);
});

test('엔진 ①: 서버 밀어내기는 보낸 자리 기준 차이로(3 m 넘으면 서버 자리 그대로), 날면 잡초·채석·심기·눈싸움 거절', () => {
  assert.match(read('public/app.js'), /const again = Date\.now\(\) - plazaCorrectedAt < 1500; plazaCorrectedAt = Date\.now\(\); const cur = again \|\| Math\.hypot\(dx, dz\) > 3 \? null : c\.pose\(\);[^]*? plaza\.controller\?\.correctTo\?\.\(cur \? cur\.x \+ dx : data\.x, cur \? cur\.z \+ dz : data\.z\);/);
  const sv = read('server.js');
  assert.equal((sv.match(/flying\((session\.token|t)\)\) return sendError\(res, 409, 'FLYING'/g) || []).length, 5, 'weed · quarry tap · quarry start · plant · snowball');
});
