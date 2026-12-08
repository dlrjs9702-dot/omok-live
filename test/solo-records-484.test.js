'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Reflex = require('../lib/reflex');

// 1.10.484 결정 256: long puzzle rounds kept 3 hours; the cards and 오늘의 문제 sent through the same once-more + 다시 보내기
test('484 기록 보내기: 블록 퍼즐 · 수박 · 숫자 밀기 3시간, 나머지 1시간, 카드 · 퍼즐도 다시 보내기, 끊김은 한국어', () => {
  for (const g of ['slide', 'blockpuzzle', 'watermelon']) assert.equal(Reflex.runMsOf(g), 3 * 3600e3, g);
  for (const g of ['whack', 'rhythm', 'racing', 'apple10']) assert.equal(Reflex.runMsOf(g), 3600e3, g);
  const rx = fs.readFileSync(path.join(__dirname, '..', 'public', 'reflex', 'reflex.js'), 'utf8');
  for (const p of ['reflex', 'cards', 'puzzle']) assert.ok(rx.includes(`sendWith(line, () => api('/api/solo/${p}/finish'`), p);
  const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  assert.ok(app.includes("if (error?.name === 'AbortError') throw error;") && app.includes("throw new Error('인터넷 연결이 끊겼어요")); /* (a cancel stays a cancel) */
});
