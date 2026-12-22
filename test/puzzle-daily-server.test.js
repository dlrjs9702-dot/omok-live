'use strict';
const rmAtExit = require('../test-support/rm-at-exit');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const PuzzleDaily = require('../lib/puzzle-daily');
const { kstDate } = require('../lib/point-store');
const { boot } = require('../test-support/test-server');
const { pinClock } = require('../test-support/fake-clock'); const CLOCK = pinClock(); // (466 결정 186: this file and its servers on one fixed day -- not the day it is run)

// v1.10.69 오늘의 문제 (한판마당 자료): the server makes the day's answer again with the page's own generator, pays the
// first right answer of a game, level and day once, nothing for a wrong board, another day or a time nobody solves in.
test('오늘의 문제 정답: 네 퍼즐 모두 같은 날·난이도면 같은 정답, 틀린 판·다른 버전은 아님', async () => {
  const date = '2026-10-12';
  for (const game of Object.keys(PuzzleDaily.GAMES)) {
    const a = await PuzzleDaily.answer(game, 'easy', date);
    assert.ok(Array.isArray(a) && a.length > 0, game);
    assert.equal(await PuzzleDaily.verify(game, 'easy', { date, v: 1, sol: a }), true, game);
    assert.equal(await PuzzleDaily.verify(game, 'easy', { date, v: 1, sol: a.map((v, i) => (i ? v : v === 1 ? 2 : 1)) }), false, game);
    assert.equal(await PuzzleDaily.verify(game, 'easy', { date, v: 2, sol: a }), false, game);
  }
  assert.notDeepEqual(await PuzzleDaily.answer('sudoku', 'easy', date), await PuzzleDaily.answer('sudoku', 'easy', '2026-10-13'));
  assert.equal(await PuzzleDaily.verify('chess', 'easy', { date, sol: [] }), false);
});

test('오늘의 문제 API: 처음 맞힌 한 번만 기록(G-포인트: 포인트 없음), 틀린 판·지난 날 거부', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'puzzle-server-'));
  rmAtExit(dir); /* (after the servers stop: test-support/rm-at-exit) */
  const server = await boot(t, dir, CLOCK); const { req } = server;
  const sa = await server.enter(await server.issue('퍼즐러')); assert.ok(sa, server.logs());
  const balance = async () => (await req('/api/points', sa)).data.balance;
  const info = (await req('/api/solo/puzzle', sa)).data;
  assert.equal(info.points, undefined);
  assert.deepEqual(Object.keys(info.records), ['sudoku', 'nonogram', 'hashi', 'circuit', 'lightup' /* (H1 불빛 채우기) */]);
  const other = await server.enter(await server.issue('다른퍼즐러'));
  assert.match(info.uid, /^[0-9a-f]{16}$/); // each account's own progress in the browser (Codex review)
  assert.notEqual((await req('/api/solo/puzzle', other)).data.uid, info.uid);
  assert.equal((await req('/api/solo/puzzle', sa)).data.uid, info.uid);
  const date = kstDate(Date.now());
  const sol = await PuzzleDaily.answer('sudoku', 'easy', date);
  const finish = (body) => req('/api/solo/puzzle/finish', sa, { game: 'sudoku', level: 'easy', ...body });
  assert.equal((await req('/api/solo/puzzle/start', sa, { game: 'sudoku', level: 'huge' })).status, 400);
  assert.equal((await req('/api/solo/puzzle/start', sa, { game: 'sudoku', level: 'easy' })).status, 200);
  const start = await balance();
  assert.equal((await finish({ score: 300000, proof: { date, v: 1, sol: Array(81).fill(1) } })).status, 400, '틀린 판');
  assert.equal((await finish({ score: 300000, proof: { date: '2026-01-01', v: 1, sol } })).status, 400, '지난 날');
  const quick = (await finish({ score: 300000, proof: { date, v: 1, sol } })).data; // opened a moment ago
  assert.deepEqual([quick.fast, quick.points, quick.already, quick.weekRank], [true, undefined, false, null]); // (too fast: on no week's board)
  assert.equal((await finish({ score: 300000, proof: { date, v: 1, sol } })).data.already, true, '그날 한 번만');
  assert.equal(await balance(), start);

  // another level, opened long enough ago (no start known, as after a restart: the time it claims decides)
  const hard = await PuzzleDaily.answer('hashi', 'normal', date);
  const paid = (await req('/api/solo/puzzle/finish', sa, { game: 'hashi', level: 'normal', score: 95000, proof: { date, v: 1, sol: hard } })).data;
  assert.deepEqual([paid.points, paid.best, paid.newBest], [undefined, 95000, true]);
  assert.equal(await balance(), start);
  assert.deepEqual((await req('/api/solo/puzzle', sa)).data.records.hashi, { normal: { best: 95000, clears: 1 } });
});

/* (#773 2nd read, Codex 561~600 P1 · 596: a kept record sent again counts its mission again -- but yesterday's puzzle, solved yesterday,
   sent again today is not in today's mission day: no mission for it) */
test('어제 푼 문제를 오늘 다시 보내도 오늘 미션은 그대로', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'puzzle-mission-')); rmAtExit(dir);
  const server = await boot(t, dir, { ...CLOCK, SESSION_MAX_HOURS: '100000', SESSION_IDLE_MINUTES: '100000000' }); /* (the session through the clock's jump) */ const { req } = server;
  const sa = await server.enter(await server.issue('미션퍼즐')); assert.ok(sa, server.logs());
  const date = kstDate(Date.now()); const sol = await PuzzleDaily.answer('sudoku', 'easy', date);
  const send = () => req('/api/solo/puzzle/finish', sa, { game: 'sudoku', level: 'easy', score: 300000, proof: { date, v: 1, sol } });
  assert.equal((await req('/api/test/rewards', sa, {})).status, 200); /* (a test account: missions on) */
  const first = (await req('/api/missions', sa)).data;
  assert.equal((await send()).data.already, false);
  for (let i = 0; i < 20 && JSON.stringify((await req('/api/missions', sa)).data) === JSON.stringify(first); i += 1) await new Promise((r) => setTimeout(r, 100));
  assert.notDeepEqual((await req('/api/missions', sa)).data, first, '오늘 푼 것은 미션에 들어감');
  assert.equal((await req('/api/test/server-clock', null, { at: Date.now() + 12.1 * 3600e3 } /* (just past midnight: the pinned noon + 12 h -- a day on, the session is gone) */)).status, 200);
  const before = (await req('/api/missions', sa)).data;
  const again = await send(); assert.equal(again.data.already, true, JSON.stringify([again.status, again.data]));
  assert.deepEqual((await req('/api/missions', sa)).data, before, '오늘 미션 그대로');
});
