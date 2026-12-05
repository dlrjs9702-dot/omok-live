'use strict';
// 1.10.465 Codex 452~460 #8 · #14 · #15 · #18 (결정 186): 질주 레이싱 -- the server's longest record is the game's own timeout; the race's sounds
// all there; the record clock on the real time; a race out of time sends nothing
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Reflex = require('../lib/reflex');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

test('465 레이싱: 제한 시간 같음 · 효과음 다 있음 · 실제 시간 · 시간 초과는 안 보냄', () => {
  const timeout = Number(read('public/reflex/js/games/racing-core.js').match(/timeout:\s*(\d+)/)[1]);
  assert.equal(Reflex.GAMES.racing.max, timeout * 1000, '서버 최대 = 화면 제한');
  assert.equal(Reflex.judge('racing', 'normal', timeout * 1000 + 1000, timeout * 1000 + 2000), 'score', '제한 넘은 기록은 받지 않음');
  assert.equal(Reflex.judge('racing', 'normal', 60000, 61000), 'ok');
  // #14: every E.sfx.<name> the race calls is in the shared sounds, or called with ?.
  const audio = read('public/reflex/js/audio.js'); const race = read('public/reflex/js/games/racing.js');
  for (const [, name, opt] of race.matchAll(/E\.sfx\.([a-zA-Z]+)(\?\.)?\(/g)) assert.ok(opt || new RegExp(String.raw`\n\s+${name}: `).test(audio), `sfx.${name}`);
  for (const name of ['light', 'thud', 'whoosh', 'graze']) assert.match(audio, new RegExp(String.raw`\n\s+${name}: `), name);
  // #15: no 1/30 cut of the frame's time -- the real time run in small steps
  assert.doesNotMatch(race, /dt = Math\.min\(dt, 1 \/ 30\)/); assert.match(race, /this\.step\(d\)/);
  // #18: no score, nothing sent
  assert.match(read('public/reflex/reflex.js'), /if \(score == null\) \{ line\.textContent = '기록 없이 끝났어요'; return; \}/);
});
