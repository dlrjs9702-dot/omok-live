'use strict';
// 1.10.466 해 넘김 예행연습 (결정 186): the whole server's clock walked from 2026-12-30 over 12/31 23:50 -> 1/1 00:10 (KST) to the
// first Monday (1/4), the minute tickers run at each step -- every daily and weekly settling once and right over the year's turn.
// For the next year: change YEAR (the festivals' own days are read from the calendar, so a missing year's countdown fails here).
const rmAtExit = require('../test-support/rm-at-exit');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { boot } = require('../test-support/test-server');
const Calendar = require('../public/plaza/island-calendar');
const IslandStore = require('../public/plaza/island-store');
const Terrain = require('../public/plaza/island-terrain');
const SoloRanking = require('../public/solo-ranking');

const YEAR = 2026; const NEXT = YEAR + 1;
const at = (s) => Date.parse(`${s}+09:00`);
const EVE = `${YEAR}-12-31`; const NEW = `${NEXT}-01-01`;

test(`해 넘김 ${YEAR} → ${NEXT}: 출석 · 세금 · 오늘의 물건 · 카운트다운 · 대회 · 주식 · 별 · 주간 순위가 한 번씩, 맞게`, async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'newyear-')); rmAtExit(dir);
  // (sessions live through the clock's jumps: weeks, not hours)
  const server = await boot(t, dir, { TEST_SERVER_CLOCK: '1', SESSION_MAX_HOURS: '100000', SESSION_IDLE_MINUTES: '100000000' }); const { req } = server;
  let a = null; /* (each step: the clock moved and the tickers run, then a visit noted -- the tax takes those who come, 454 휴식 보호) */
  const clock = async (s) => { const r = await req('/api/test/server-clock', null, { at: at(s) }); assert.equal(r.status, 200, s); assert.ok(Math.abs(r.data.now - at(s)) < 5000); if (a) await req('/api/test/visit', a, {}); };
  await clock(`${YEAR}-12-30T12:00:00`);
  a = await server.enter(await server.issue('해넘김')); await req('/api/test/visit', a, {});
  const key = (await req('/api/admin/keys', server.admin)).data.keys.find((k) => k.label === '해넘김');
  await req(`/api/admin/keys/${key.id}/points`, server.admin, { amount: 900000, category: 'other', memo: '시험', requestId: crypto.randomUUID() });
  const attend = () => req('/api/points/attendance', a, {}).then((r) => r.data);
  const festival = () => req('/api/island/festival', a).then((r) => r.data);
  const midnightOpen = async () => (await festival()).festival?.tasks.find((x) => x.id === 'midnight')?.open;
  const contestIds = []; const ticks = [];
  const look = async (s) => { // (what every step reads: no error, the market's clock and the contests going one way)
    const st = await req('/api/island/stocks', a); assert.equal(st.status, 200, `주식 ${s}`); ticks.push(st.data.tick);
    const c = await req('/api/island/contest', a); assert.equal(c.status, 200, `대회 ${s}`); contestIds.push(c.data.contest.id);
    assert.equal((await req('/api/island/stars', a)).status, 200, `별 ${s}`);
  };

  // 12/30: attended, a record in the week (Mon 12/28 .. Sun 1/3) -- the week the year turns in
  await look('12/30'); assert.equal((await attend()).streak, 1);
  const g = SoloRanking.GAMES.find((x) => SoloRanking.TROPHY[x.id]);
  assert.equal((await req('/api/test/solo/record', a, { game: g.id, level: g.board, ms: g.higher ? 50 : 30000 })).status, 200);
  assert.equal((await req(`/api/solo/ranking?game=${g.id}&level=${g.board}`, a)).data.week, `${YEAR}-12-28`);

  // 12/31 23:50: the countdown on, its midnight task not yet; the store's day and the tax day the old year's
  await clock(`${EVE}T23:50:00`); await look('23:50');
  { const x = await attend(); assert.deepEqual([x.granted, x.streak, x.date], [true, 2, EVE]); }
  { const f = (await festival()).festival; assert.equal(f?.id, `countdown-${YEAR}`); assert.equal(await midnightOpen(), false); }
  assert.equal((await req('/api/island/store', a)).data.day, EVE);
  assert.equal(Calendar.countdownText(at(`${EVE}T23:50:00`), Calendar.FESTIVALS.find((f) => f.id === `countdown-${YEAR}`)).phase, 'clock');
  await clock(`${EVE}T23:59:50`); assert.equal((await attend()).granted, false, '같은 날 두 번 없음');

  // 1/1 00:00:05: a new day -- attendance goes on over the year (streak 3), the month card the new month's, the store's goods
  // the new day's, the midnight task open; the taxes: each day once
  await clock(`${NEW}T00:00:05`); await look('00:00');
  { const x = await attend(); assert.deepEqual([x.granted, x.streak, x.date], [true, 3, NEW], '연속 출석이 해를 넘어 이어짐'); }
  { const m = (await req('/api/points/attendance/month', a)).data; assert.deepEqual([m.month, m.today, m.days, m.streak], [`${NEXT}-01`, 1, [1], 3]); }
  { const s = (await req('/api/island/store', a)).data; assert.equal(s.day, NEW);
    const today = s.goods.filter((x) => x.today).map((x) => x.itemId); assert.deepEqual(today, IslandStore.todayOf(NEW).map((x) => x.id)); assert.ok(today.every((id, i) => s.goods.filter((x) => x.today)[i].left === s.goods.filter((x) => x.today)[i].max), '새 날 한도 다시'); }
  assert.equal(await midnightOpen(), true, '0시 대청마당 열림');
  { const B = Calendar.PLACES.board; await req('/api/plaza/state', a, { x: B.x, z: B.z + 4, yaw: 0, moving: false });
    await req('/api/test/festival/titlefail', null, { n: 1 }); const cut = await req('/api/island/festival/midnight', a, {}); assert.equal(cut.status, 500, '칭호 저장 실패 (도장은 저장됨)');
    const mine = async () => (await req('/api/test/story', a, {})).data.titles; assert.equal((await mine()).includes(Calendar.festivalAt(Date.parse(`${NEW}T00:00:05+09:00`)).tasks.midnight.title), false);
    await festival(); assert.equal((await mine()).length > 0 && (await mine()).some((t) => Calendar.titleOf(t)?.name === '해피 뉴 이어'), true, 'Codex 541 B4: 다음 행사 보기에 칭호');
    const got = await req('/api/island/festival/midnight', a, {}); assert.equal(got.status, 200, JSON.stringify(got.data)); assert.equal(got.data.title?.name, '해피 뉴 이어'); }
  await clock(`${NEW}T00:05:00`); await look('00:05'); assert.equal((await req('/api/island/festival/midnight', a, {})).data.added, 0, '칭호 · 도장 한 번');
  { const tax = (await req('/api/island/tax', a)).data; assert.equal(tax.today, NEW); const days = (tax.bills || []).map((b) => b.day);
    assert.deepEqual((tax.bills || []).map((b) => [b.day, b.due]), [[EVE, `${NEXT}-01-03`], [NEW, `${NEXT}-01-04`]], `세금 하루 한 번, 낼 날은 해를 넘어 (${JSON.stringify(tax.bills)})`); }
  await clock(`${NEW}T00:10:00`); assert.equal(await midnightOpen(), false, '0시 10분에 닫힘'); assert.equal((await festival()).festival?.id, `countdown-${YEAR}`);
  // 결정 189 A (1.10.467): the Christmas market open through the countdown (00:30), shut at its end (01:00) -- the winter decor stays
  const market = () => req('/api/island/market/buy', a, { stall: Calendar.PLACES.market[0].id, requestId: crypto.randomUUID().replace(/-/g, '') }).then((r) => r.data.error || 'OK');
  await clock(`${NEW}T00:30:00`); assert.notEqual(await market(), 'CLOSED', '0시 30분: 마켓 열림');
  await clock(`${NEW}T01:00:00`); await look('01:00'); assert.equal((await festival()).festival, null, '1시에 행사 끝'); assert.equal(await market(), 'CLOSED', '1시: 마켓 닫힘');

  // after Christmas: the festival over (no stall), the winter decor while it is December, gone in January
  await clock(`${YEAR}-12-30T12:00:00`); assert.equal((await festival()).festival?.id, `christmas-${YEAR}`, '크리스마스는 12-30까지 (결정 234)');
  await clock(`${YEAR}-12-31T12:00:00`); assert.equal((await festival()).festival, null, '크리스마스 끝');
  assert.equal(Terrain.isWinterFest(at(`${YEAR}-12-26T12:00:00`)), true); assert.equal(Terrain.isWinterFest(at(`${EVE}T23:59:59`)), true); assert.equal(Terrain.isWinterFest(at(`${NEW}T00:00:00`)), true, '1/1 0시 카운트다운 중에도 겨울 장식 (결정 189 A)');
  assert.equal(Terrain.isWinterFest(at(`${NEXT}-01-15T12:00:00`)), true, '1/15 겨울 장식 켜짐'); assert.equal(Terrain.isWinterFest(at(`${NEXT}-02-28T23:59:59`)), true, '2월 말까지');
  assert.equal(Terrain.isWinterFest(at(`${NEXT}-03-01T00:00:00`)), false, '3/1 0시 꺼짐'); assert.equal(Terrain.isWinterFest(at(`${YEAR}-11-30T23:59:59`)), false, '12월 전에는 없음');

  // the first Monday: the week of the year's turn (12/28) settled once -- its trophy given, a second run gives none
  await clock(`${NEXT}-01-03T23:50:00`); await look('1/3');
  const trophies = async () => (await req('/api/island/furniture/mine', a)).data.pieces.filter((p) => p.id === SoloRanking.trophyGood(SoloRanking.TROPHY[g.id], SoloRanking.METALS[0]));
  assert.equal((await trophies()).length, 0);
  await clock(`${NEXT}-01-04T00:10:00`); await look('1/4');
  assert.equal((await trophies()).length, 1, '12/28 주 1위 트로피');
  assert.match((await trophies())[0].line, /12월 4주/);
  await clock(`${NEXT}-01-04T00:20:00`); assert.equal((await trophies()).length, 1, '두 번 정산 없음');
  assert.equal((await req(`/api/solo/ranking?game=${g.id}&level=${g.board}`, a)).data.week, `${NEXT}-01-04`);

  // over the whole walk: contests by their ids only forward, the market's ticks too, no settling error
  const order = (xs) => xs.every((x, i) => i === 0 || x >= xs[i - 1]);
  assert.ok(order(ticks), `주식 틱 ${ticks}`);
  const n = (id) => Number(String(id).replace(/\D/g, '')); assert.ok(order(contestIds.map(n)), `대회 ${contestIds}`);
  assert.doesNotMatch(String(server.logs()), /실패/);
});
