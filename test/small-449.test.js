'use strict';
// 1.10.449 작은 손질 일곱: the game hall's puzzle cards say records only; every islander's own tag colour (white letters 4.5:1);
// 한결 해요체 · 느티 하오체 · 꽃님 「새싹아」; the player's confirms on the island's paper; the event's 「오늘 하루 보지 않기」 a box to tick
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

test('449 게임관 · 이름표 색 · 주민 말투', () => {
  const cat = read('public/gamehall-catalog.js'); assert.doesNotMatch(cat, /한 번만 포인트/); assert.equal(cat.match(/오늘의 문제는 처음 푼 기록만 남아요/g).length, 2);
  const C = require('../public/plaza/island-cast.js'); assert.equal(C.RESIDENTS.length, 28);
  const lin = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const L = (h) => [1, 3, 5].map((i) => lin(parseInt(h.slice(i, i + 2), 16))).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
  for (const r of C.RESIDENTS) { assert.match(r.tagColor || '', /^#[0-9a-f]{6}$/, r.name); assert.ok(1.05 / (L(r.tagColor) + 0.05) >= 4.5, `${r.name} ${r.tagColor}`); }
  assert.equal(new Set(C.RESIDENTS.map((r) => r.tagColor)).size, 28);
  const { STORIES } = require('../lib/island-quests.js'); const lines = (k) => [...STORIES[k].steps.map((s) => s.ask), STORIES[k].thanks];
  for (const l of lines('librarian')) assert.match(l, /요[.!?]|요\. |세요|래요/, `한결 해요체: ${l}`);
  for (const l of lines('librarian')) assert.doesNotMatch(l, /구나|주렴|겠니|고맙다/, l);
  for (const l of lines('grandpa')) assert.doesNotMatch(l, /제자 AI|겠나|구먼|보게|오게|이었네/, `느티 하오체: ${l}`);
  for (const l of lines('granny')) assert.match(l, /새싹아/, `꽃님: ${l}`);
});

test('449 확인 창 · 오늘 하루 보지 않기', () => {
  const app = read('public/app.js'); const html = read('public/index.html');
  for (const said of ['친구를 끊을까요', '그만둘까요? 다시 말을 걸면', '선물할까요', 'P에 살까요', '기권할까요']) assert.doesNotMatch(app, new RegExp(`confirm\\([^)]*${said.replace(/[?.]/g, '\\$&')}`), said);
  assert.doesNotMatch(app, /confirm\(endPausedMsg\(\)\)/);
  assert.match(html, /<dialog id="askYesDialog" class="logoutDialog askYesDialog isle-sheet"/);
  assert.match(html, /<label class="eventDismissRow"><input id="eventHideToday" type="checkbox"> 오늘 하루 보지 않기<\/label>/); assert.doesNotMatch(html, /eventDismissInput/);
});
