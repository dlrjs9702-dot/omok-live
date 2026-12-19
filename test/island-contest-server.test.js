'use strict';
// v1.10.238 섬 대회 천막 (문제 기록 1103 7, gamecenter-notes docs/issue-log-review-20261103.md 7-3): the contest's rounds are
// the game hall's solo games opened at the 대청마당 tent -- the server checks the contest is on, its game, and that I stand by
// the tent; the round's level is the contest's, a card contest's deal the same for everyone; a round from the game hall
// keeps its record only there. (The turn of events, no 낚시 or 잡초: lib/island-contest.js's own checks, run by island-a4.)
const rmAtExit = require('../test-support/rm-at-exit');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { boot } = require('../test-support/test-server');
const { pinClock } = require('../test-support/fake-clock'); const CLOCK = pinClock(); // (466 결정 186: this file and its servers on one fixed day -- not the day it is run)
const Calendar = require('../public/plaza/island-calendar');

test('섬 대회 천막 서버: 천막에서 연 판만 대회 기록, 대회 난이도, 카드는 모두 같은 패', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'contest-server-')); rmAtExit(dir); /* (after the servers stop: test-support/rm-at-exit) */
  const { req, issue, enter, admin } = await boot(t, dir, CLOCK);
  const a = await enter(await issue('대회손님')); const b = await enter(await issue('대회이웃'));
  const K = Calendar.PLACES.keeper; const stand = (s, x, z) => req('/api/plaza/state', s, { x, z, yaw: 0, moving: false });
  const start = (s, game, extra = {}) => req('/api/solo/reflex/start', s, { game, level: 'easy', ...extra });
  const round = async (s, game, score, extra) => { const r = await start(s, game, extra); assert.equal(r.status, 200, JSON.stringify(r.data)); await req('/api/test/reflex/age', s, { id: r.data.id, ageMs: 31000 }); return (await req('/api/solo/reflex/finish', s, { id: r.data.id, score })).data; };
  const noFestival = () => req('/api/test/festival/clock', null, { at: Date.parse('2026-11-10T15:00:00+09:00'), tick: true }); /* (381: no festival's stamp in the records, whatever today is) */
  try {
    await noFestival();
    assert.equal((await req('/api/test/contest/clock', a, { to: 'live', kind: 'whack' })).data.phase, 'live');
    const view = (await req('/api/island/contest', a)).data;
    assert.equal(view.contest.tent, true); assert.equal(view.contest.game, 'whack'); assert.equal(view.contest.level, 'normal');
    // the game hall's round: its own record, not the contest's
    assert.equal((await round(a, 'whack', 300)).contest, null);
    assert.deepEqual((await req('/api/island/contest', a)).data.top, []);
    // away from the tent: no contest round; by it: one, at the contest's level (whatever was asked)
    assert.equal((await start(a, 'whack', { contest: true })).data.error, 'TOO_FAR'); // (no pass yet)
    await stand(a, K.x + 30, K.z); assert.equal((await req('/api/island/contest/join', a, {})).data.error, 'TOO_FAR');
    await stand(a, K.x, K.z); await stand(b, K.x + 1, K.z);
    for (const s of [a, b]) assert.equal((await req('/api/island/contest/join', s, {})).data.game, 'whack'); // (「참가하기」 by the tent: the pass)
    assert.equal((await start(a, 'colorfind', { contest: true })).data.error, 'BAD_LEVEL'); // (not this week's game)
    /* (381 사용자 결정 14: in a festival the day's first record is its 「섬 대회 참가」 stamp -- once a day) */
    await req('/api/test/festival/clock', null, { at: Date.parse('2026-11-21T15:00:00+09:00'), tick: true });
    assert.deepEqual((await round(a, 'whack', 260, { contest: true })).contest, { score: 260, rank: 1, stamp: 1 });
    assert.deepEqual((await round(b, 'whack', 280, { contest: true })).contest, { score: 280, rank: 1, stamp: 1 });
    assert.deepEqual((await round(a, 'whack', 240, { contest: true })).contest, { score: 260, rank: 2 }); // (my best kept; the stamp once)
    assert.equal((await req('/api/island/festival', a)).data.festival.tasks.find((x) => x.id === 'islandContest').today, 1);
    await noFestival();
    const live = (await req('/api/island/contest', a)).data;
    assert.deepEqual(live.top.map((r) => [r.name, r.score]), [['대회이웃', 280], ['대회손님', 260]]); assert.deepEqual(live.mine, { score: 260, rank: 2 });
    // 대회 순위 (notes docs/contest-results-20261110.md): the open contest's whole board, mine marked, no accounts out; the tent
    // standing all day, 가락 sent walking to it for its hours (the server's `contest:tent` hold at its keeper spot)
    const open = (await req('/api/island/contest/history', b)).data;
    assert.deepEqual(open.live.ranks, [{ rank: 1, name: '대회이웃', score: 280, mine: true }, { rank: 2, name: '대회손님', score: 260 }]); assert.ok(!JSON.stringify(open).includes('account'));
    assert.equal(live.contest.stands, true); assert.equal(live.contest.duty, true);
    const garak = require('../public/plaza/island-cast').RESIDENTS.findIndex((r) => r.reg === 'garak'); const held = async () => (await req('/api/island/resident/bye', a, { n: -1 })).data.residents?.[garak]?.hold || null;
    const h = await held(); assert.equal(h?.eventId, 'contest:tent'); assert.deepEqual([h.x, h.z], [K.x, K.z]); assert.ok(h.arriveAt > Date.now() && h.from, JSON.stringify(h));
    // a card contest: one deal for everyone (a game hall deal its own)
    await req('/api/test/contest/clock', a, { to: 'live', kind: 'klondike' });
    const deal = async (s, extra) => (await req('/api/solo/cards/start', s, { game: 'klondike', level: 'hard', ...extra })).data;
    const [da, db] = [await deal(a, { contest: true }), await deal(b, { contest: true })];
    assert.ok(Number.isInteger(da.seed)); assert.equal(da.seed, db.seed);
    const free = [await deal(a), await deal(a)]; assert.notEqual(free[0].seed, free[1].seed);
    // a time contest: the shorter is better
    await req('/api/test/contest/clock', a, { to: 'live', kind: 'reaction' });
    assert.deepEqual((await round(a, 'reaction', 320, { contest: true })).contest, { score: 320, rank: 1 });
    assert.deepEqual((await round(b, 'reaction', 250, { contest: true })).contest, { score: 250, rank: 1 });
    assert.deepEqual((await round(a, 'reaction', 400, { contest: true })).contest, { score: 320, rank: 2 });
    // (총괄 238 검토 1) settled into its own result: E1's settling (its Saturday 낚시 keeps `contestResult` and 영웅마루) and
    // A4's again leave it as it is -- its winner on its own statue before the 게임관
    assert.equal((await req('/api/test/contest/clock', a, { to: 'end' })).data.phase, 'done');
    const last = (await req('/api/island/contest', a)).data.last; assert.equal(last.id, live.contest.id); assert.deepEqual(last.top.map((r) => r.name), ['대회이웃', '대회손님']);
    assert.deepEqual([last.rewarded, last.winner, last.solo], [false, null, 1000], '498 A: 셋이 안 되면 순위 상 · 동상 없이 둘 다 참가 상');
    await req('/api/test/weekly/settle', a, { day: Calendar.dayOf(Date.now()) }); await req('/api/test/weekly/settle', a, { all: true });
    await req('/api/test/contest/clock', a, { to: 'end' });
    assert.deepEqual((await req('/api/island/contest', a)).data.last, last);
    // 대회 순위: everyone's place kept once settled (the time contest: the shorter first), mine marked; the tent's half hour over:
    // 가락 sent home (on the route grid from the tent)
    const kept = (await req('/api/island/contest/history', a)).data; assert.equal(kept.live, null); assert.equal(kept.history.length, 1); assert.equal(kept.history[0].id, live.contest.id);
    assert.deepEqual(kept.history[0].ranks, [{ rank: 1, name: '대회이웃', score: 250 }, { rank: 2, name: '대회손님', score: 320, mine: true }]); assert.equal(kept.history[0].entrants, 2);
    await req('/api/test/contest/clock', a, { to: 'after' }); const home = await held(); assert.equal(home?.eventId, 'contest:back', JSON.stringify(home));
    assert.ok(Math.hypot(home.from.x - K.x, home.from.z - K.z) < 2);
  } finally { await req('/api/test/contest/clock', a, { to: 'reset' }); await req('/api/test/festival/clock', null, { at: 0 }); }
  // the contest over (the real clock, unless it is 14:00 now): no contest round
  const off = (await req('/api/island/contest', a)).data.contest;
  if (off.phase !== 'live') assert.equal((await start(a, off.game, { contest: true })).data.error, 'CONTEST_CLOSED');
  // the administrator: the next contest's game chosen (the turn otherwise), the games only; v1.10.241 매일 대회: no weekday,
  // and only a contest not yet begun (Codex 10판 P3: an open or past one keeps its event)
  const g = (await req('/api/admin/contest', admin)).data; assert.ok(g.kinds.whack && !g.kinds.fish && !g.kinds.weed);
  const pick = g.next.kind === 'spider' ? 'stairs' : 'spider';
  assert.ok(Number.isInteger(g.next.day) && g.next.start > Date.now() && g.config.day === undefined);
  assert.equal((await req('/api/admin/contest', admin, { ...g.config, contestId: g.next.id, kind: pick })).status, 200);
  assert.equal((await req('/api/admin/contest', admin)).data.next.kind, pick);
  assert.equal((await req('/api/admin/contest', admin, { ...g.config, contestId: g.next.id, kind: 'fish' })).status, 400); assert.equal((await req('/api/admin/contest', admin)).data.next.kind, pick); // (낚시: not an event)
  const started = await req('/api/admin/contest', admin, { ...g.config, contestId: `contest_d${g.next.day - 1}`, kind: pick }); assert.equal(started.status, 409); /* (465 #5: by the id -- an earlier one, or the page's next gone by) */ assert.equal((await req('/api/admin/contest', admin, { ...g.config, day: g.next.day, kind: pick })).data.error, 'BAD_CONTEST', '날만으로는 바꾸지 않음'); assert.equal(started.data.error, 'CONTEST_STARTED'); // (today's begun, or yesterday's)
  assert.equal((await req('/api/admin/contest', admin, { ...g.config, hour: 25 })).status, 400); assert.equal((await req('/api/admin/contest', admin, { ...g.config, minutes: 45 })).data.config.minutes, 45); // (the time and length alone)
});

// 479 (결정 228 B): one entrant -- no places, no statue, a small 격려금 (the 참가상) once; the popular four are events
test('479 섬 대회: 혼자 참가하면 격려금, 인기 종목 4개', async (t) => {
  const IslandContest = require('../lib/island-contest');
  for (const k of ['apple10', 'bullets', 'watermelon', 'racing']) assert.ok(IslandContest.ORDER.includes(k) && IslandContest.KINDS[k], k);
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'contest-solo-')); rmAtExit(dir);
  const { req, issue, enter } = await boot(t, dir, CLOCK);
  const a = await enter(await issue('혼자손님')); const K = Calendar.PLACES.keeper;
  try {
    await req('/api/test/festival/clock', null, { at: Date.parse('2026-11-10T15:00:00+09:00'), tick: true });
    await req('/api/plaza/state', a, { x: K.x, z: K.z, yaw: 0, moving: false });
    /* (review.mjs P2: a 'scored' event -- 사과 -- through the tent's round as the others) */
    await req('/api/test/contest/clock', a, { to: 'live', kind: 'apple10' }); assert.equal((await req('/api/island/contest/join', a, {})).data.game, 'apple10');
    const p = await req('/api/solo/reflex/start', a, { game: 'apple10', contest: true }); assert.equal(p.status, 200, JSON.stringify(p.data)); await req('/api/test/reflex/age', a, { id: p.data.id, ageMs: 31000 });
    assert.deepEqual((await req('/api/solo/reflex/finish', a, { id: p.data.id, score: 80 })).data.contest, { score: 80, rank: 1 });
    assert.equal((await req('/api/test/contest/clock', a, { to: 'live', kind: 'racing' })).data.phase, 'live');
    assert.equal((await req('/api/island/contest/join', a, {})).data.game, 'racing');
    const r = await req('/api/solo/reflex/start', a, { game: 'racing', contest: true }); assert.equal(r.status, 200, JSON.stringify(r.data));
    await req('/api/test/reflex/age', a, { id: r.data.id, ageMs: 41000 });
    const fin = (await req('/api/solo/reflex/finish', a, { id: r.data.id, score: 40000 })); assert.deepEqual(fin.data.contest, { score: 40000, rank: 1 }, JSON.stringify(fin.data));
    /* (479: 총알 피하기 · 레이싱 records were never saved -- not in the store's solo games) */
    const g = await req('/api/solo/reflex/start', a, { game: 'bullets', level: 'normal' }); await req('/api/test/reflex/age', a, { id: g.data.id, ageMs: 31000 });
    const gf = await req('/api/solo/reflex/finish', a, { id: g.data.id, score: 600 }); assert.equal(gf.status, 200, JSON.stringify(gf.data)); assert.equal(gf.data.best, 600);
    const before = (await req('/api/points', a)).data.balance;
    await req('/api/test/contest/clock', a, { to: 'end', forget: true }); /* (485 Codex A1: a restart before the settling -- the entrant read back from the store) */
    const last = (await req('/api/island/contest', a)).data.last;
    assert.equal(last.rewarded, false); assert.equal(last.winner, null); assert.equal(last.entrants, 1); assert.equal(last.solo, IslandContest.REWARDS.join);
    assert.equal((await req('/api/points', a)).data.balance, before + IslandContest.REWARDS.join);
    await req('/api/test/contest/clock', a, { to: 'end' }); assert.equal((await req('/api/points', a)).data.balance, before + IslandContest.REWARDS.join, '한 번만');
  } finally { await req('/api/test/contest/clock', a, { to: 'reset' }); await req('/api/test/festival/clock', null, { at: 0 }); }
});
