'use strict';
// E1 행사 달력: Seoul's dates at the edges, the weekly contests' days and hours, the administrator's override; the stamp rules
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../public/plaza/island-calendar');
const at = (s) => Date.parse(`${s}+09:00`);

// 381 사용자 결정 14 「A, 매일 하는 대회 섬대회로」: the weekend contests off -- their line hidden and closed; 「섬 대회 참가」 in its place, once a day
test('행사 할 일: 주말 대회가 꺼져 있으면 「매주 대회 참가」는 안 보이고, 「섬 대회 참가」 도장 1개 하루 1번', () => {
  const F = require('../lib/island-festival'); assert.equal(C.CONTEST.on, false);
  for (const s of ['2026-11-21T15:00:00', '2026-12-05T15:00:00']) {
    const fest = C.festivalAt(at(s)); const ids = F.view(fest, null, at(s)).tasks.map((t) => t.id);
    assert.ok(!ids.includes('contest'), ids.join(',')); assert.ok(ids.includes('islandContest'), ids.join(',')); assert.equal(C.taskOpen(fest, 'contest', at(s)), false);
    const t = F.view(fest, null, at(s)).tasks.find((x) => x.id === 'islandContest'); assert.deepEqual([t.name, t.stamps, t.perDay], ['섬 대회 참가', 1, 1]);
    const one = F.award(fest, null, 'islandContest', at(s)); assert.equal(one.added, 1); assert.equal(F.award(fest, one.doc, 'islandContest', at(s)).error, 'TASK_DONE');
    assert.equal(F.award(fest, one.doc, 'islandContest', at(s) + 86400000).added, 1); /* (the next day again) */
  }
});

// 381 사용자 결정 15 A: the cooking -- a theme a day (Seoul's date, the list in turn), +30 when it fits, stamps 1 / 2 / 3 at 90 and 140
test('요리 대회: 매일 주제(날짜로 차례), 맞으면 +30점·「오늘 주제에 딱 맞아요!」, 도장 90점 미만 1·90~139 2·140 이상 3', () => {
  const F = require('../lib/island-festival');
  const days = Array.from({ length: F.COOK_THEMES.length }, (_, k) => C.addDays('2026-11-20', k)); assert.equal(new Set(days.map((d) => F.cookTheme(d).id)).size, F.COOK_THEMES.length);
  assert.deepEqual([F.cookStamps(89), F.cookStamps(90), F.cookStamps(139), F.cookStamps(140)], [1, 2, 2, 3]);
  const veg = ['harvest', 'crop_carrot', 'harvest']; /* (1.10.395 Codex 381~390 #16: two different vegetables -- one's own carrot and the field's) */ const vegDay = days.find((d) => F.cookTheme(d).id === 'veg2'); const other = days.find((d) => F.cookTheme(d).id === 'herb');
  const a = F.judgeCook(veg, vegDay); const b = F.judgeCook(veg, other); assert.equal(a.themed, true); assert.equal(b.themed, false); assert.equal(a.score - b.score, F.THEME_BONUS);
  assert.ok(a.say.startsWith('오늘 주제에 딱 맞아요!')); assert.ok(!b.say.includes('주제')); assert.equal(a.stamps, F.cookStamps(a.score));
  const fishDay = days.find((d) => F.cookTheme(d).id === 'fish'); assert.equal(F.judgeCook(['fish_goby', 'berry', 'mushroom'], fishDay).themed, true); assert.equal(F.judgeCook(['berry', 'berry', 'berry'], fishDay).themed, false);
  const view = F.view(C.festivalAt(Date.parse(`${vegDay}T12:00:00+09:00`)), null, Date.parse(`${vegDay}T12:00:00+09:00`)); assert.equal(view.cookTheme.name, '밭 채소 두 가지 이상');
});

test('행사 달력: 수확제는 서울 날짜 11/20 00:00 ~ 11/26 23:59, 마지막 날, 다음 행사, 관리자 끄기·옮기기', () => {
  assert.equal(C.festivalAt(at('2026-11-19T23:59:59')), null);
  assert.equal(C.festivalAt(at('2026-11-20T00:00:00')).id, 'harvest-2026');
  assert.equal(C.festivalAt(at('2026-11-26T23:59:59')).lastDay, true);
  assert.equal(C.festivalAt(at('2026-11-27T00:00:00')), null);
  assert.equal(C.nextFestival(at('2026-11-01T12:00:00')).start, '2026-11-20'); assert.equal(C.nextFestival(at('2026-12-31T12:00:00')).id, 'countdown-2026'); assert.notEqual(C.nextFestival(at('2026-12-31T18:00:00')).id, 'countdown-2026');
  assert.equal(C.festivalAt(at('2026-11-21T12:00:00'), { 'harvest-2026': { off: true } }), null);
  assert.equal(C.festivalAt(at('2026-11-02T12:00:00'), { 'harvest-2026': { start: '2026-11-01', end: '2026-11-03' } }).end, '2026-11-03');
});

// v1.10.233: the weekend contests off -- 11/7 and 11/8 no contest, an admin's day neither
test('매주 대회 꺼짐: 11/7(토)·11/8(일)·관리자가 정한 날 모두 대회 없음', () => {
  for (const s of ['2026-11-07T12:00:00', '2026-11-08T15:00:00', '2026-11-14T12:00:00']) assert.equal(C.contestAt(at(s)), null, s);
  assert.equal(C.contestAt(at('2026-11-04T15:00:00'), { contest: { '2026-11-04': 'bug' } }), null);
  assert.equal(C.CONTEST.on, false);
});

test.skip('매주 대회: 11/7(토)부터 토 낚시·일 곤충, 10~22시만 열림, 그 전·평일은 없음, 관리자가 정한 날 (v1.10.233 꺼짐 -- 게임 대회로 돌아올 때 다시)', () => {
  assert.equal(C.contestAt(at('2026-10-31T12:00:00')), null); // (before the first)
  const sat = C.contestAt(at('2026-11-07T10:00:00')); assert.deepEqual([sat.kind, sat.open], ['fish', true]);
  assert.equal(C.contestAt(at('2026-11-07T09:59:00')).open, false); assert.equal(C.contestAt(at('2026-11-07T22:00:00')).open, false);
  assert.equal(C.contestAt(at('2026-11-08T15:00:00')).kind, 'bug'); assert.equal(C.contestAt(at('2026-11-09T15:00:00')), null);
  assert.equal(C.contestAt(at('2026-11-04T15:00:00'), { contest: { '2026-11-04': 'bug' } }).kind, 'bug');
  assert.deepEqual(C.rankOf([{ account: 'b', score: 5, at: 2 }, { account: 'a', score: 5, at: 1 }, { account: 'c', score: 9, at: 3 }]).map((r) => r.account), ['c', 'a', 'b']);
});

test('행사 칭호·물건: 칭호는 행사 칭호만, 가판대 물건은 가구 또는 칭호', () => {
  assert.equal(C.titleOf('title_event_harvest').name, '풍년'); assert.equal(C.titleOf('title_contest_fish_1').name, '낚시 대회 금상'); assert.equal(C.titleOf('nope'), null);
  for (const g of C.FESTIVALS[0].shop) assert.ok(g.kind === 'furniture' ? require('../public/plaza/island-furniture').good(g.good) : C.titleOf(g.title), g.id);
});

test('축제 도장 규칙(lib/island-festival 자체 검사)', () => { require('node:child_process').execFileSync(process.execPath, [require.resolve('../lib/island-festival')]); });

// 1.10.329 크리스마스 눈·트리 점등식 (notes christmas-boost M1·M5): the evenings and nights' light snow (17:00~06:00), the 24th and
// 25th all day white; nothing before the festival or after; the tree dark until 12-1 18:00 (1.10.338 127A: the festival from 12-1), its countdown from 17:00, lit after
test('크리스마스 눈: 저녁·밤 가벼운 눈(17~06시), 24·25일 하루 종일 화이트, 행사 밖은 없음 / 점등: 17시 카운트다운, 18시 점등', () => {
  const X = C.FESTIVALS.find((f) => f.id === 'christmas-2026');
  const snow = { '2026-11-30T20:00:00': null, '2026-12-01T16:59:59': null, '2026-12-01T17:00:00': 'light', '2026-12-02T05:59:59': 'light', '2026-12-02T06:00:00': null, '2026-12-19T17:00:00': 'light', '2026-12-23T23:00:00': 'light', '2026-12-24T00:00:00': 'white', '2026-12-25T12:00:00': 'white', '2026-12-26T00:00:00': 'light', '2026-12-30T20:00:00': 'light', '2026-12-31T20:00:00': null }; /* (결정 234: to 12-30) */
  for (const [t, want] of Object.entries(snow)) assert.equal(C.snowOf(X, at(t)), want, t);
  assert.equal(C.snowOf(C.FESTIVALS.find((f) => f.id === 'harvest-2026'), at('2026-11-21T20:00:00')), null, '다른 행사는 눈 없음');
  assert.deepEqual(C.lightingOf(X, at('2026-12-01T16:59:59')).state, 'dark');
  assert.deepEqual(C.lightingOf(X, at('2026-12-01T17:00:00')), { state: 'count', at: at('2026-12-01T18:00:00'), left: 3600000 });
  assert.equal(C.lightingOf(X, at('2026-12-01T18:00:00')).state, 'lit'); assert.equal(C.lightingOf(X, at('2026-12-19T17:30:00')).state, 'lit'); assert.equal(C.lightingOf(X, at('2026-12-30T21:00:00')).state, 'lit');
  assert.equal(C.lightingOf(null, at('2026-12-01T18:00:00')), null);
  assert.deepEqual([X.start, X.end, X.feastDay], ['2026-12-01', '2026-12-30', '2026-12-25'], '결정 234: 12-1~30, 성탄 25일');
  assert.equal(C.taskOpen(X, 'gather', at('2026-12-25T19:00:00')), true); assert.equal(C.taskOpen(X, 'gather', at('2026-12-30T19:00:00')), false, '성탄 저녁 모임은 25일 그대로');
  { const y = C.FESTIVALS.find((f) => f.id === 'christmas-2027'); assert.deepEqual([y.end, y.feastDay], ['2027-12-30', '2027-12-25']); } assert.ok(C.festivalAt(at('2026-12-01T00:00:01'))?.id === 'christmas-2026' && C.festivalAt(at('2026-11-30T23:59:59'))?.id !== 'christmas-2026');
  /* (128A: the stall's prices doubled, six more -- assets 149) */ assert.deepEqual(X.shop.map((g) => [g.id, g.stamps]), [['xmas_tree_small', 16], ['xmas_fireplace', 16], ['xmas_snow_globe', 8], ['xmas_stocking', 6], ['xmas_gingerbread_house', 8], ['title_christmas', 20], ['xmas_check_sofa', 16], ['xmas_gift_pile', 8], ['xmas_rocking_reindeer', 14], ['xmas_snowman_lamp', 8], ['xmas_gingerbread_shelf', 12], ['xmas_rug_snowflake', 10]]);
});

test('산타 썰매 (1.10.333 M6): 24일 21~22시만, 2분에 한 바퀴', () => {
  const X = C.FESTIVALS.find((f) => f.id === 'christmas-2026');
  assert.equal(C.sleighOf(X, at('2026-12-24T20:59:59')), null); assert.equal(C.sleighOf(X, at('2026-12-24T22:00:00')), null); assert.equal(C.sleighOf(X, at('2026-12-25T21:30:00')), null);
  assert.equal(C.sleighOf(X, at('2026-12-24T21:00:00')).k, 0); assert.equal(C.sleighOf(X, at('2026-12-24T21:01:00')).k, 0.5); assert.equal(C.sleighOf(X, at('2026-12-24T21:02:00')).k, 0);
  assert.equal(C.sleighOf(null, at('2026-12-24T21:30:00')), null);
});

// 478 2027 달력: the three again a year on, their own ids and every date moved
test('478 2027 달력 — 수확제 · 크리스마스 · 카운트다운 한 해 뒤', () => {
  const C = require('../public/plaza/island-calendar.js'); const at = (s) => Date.parse(`${s}+09:00`);
  assert.equal(C.nextFestival(at('2027-01-02T12:00:00'), { 'seollal-2027': { off: false } })?.id, 'seollal-2027'); /* (설날 2-01 now the next -- once turned on, 310) */ assert.equal(C.nextFestival(at('2027-03-02T12:00:00'))?.id, 'harvest-2027');
  const x = C.festivalAt(at('2027-12-24T21:30:00')); assert.equal(x.id, 'christmas-2027'); assert.deepEqual(x.snow.white, ['2027-12-24', '2027-12-25']);
  assert.ok(C.sleighOf(x, at('2027-12-24T21:30:00'))); assert.equal(C.lightingOf(x, at('2027-12-01T12:00:00')).state, 'dark');
  const c = C.festivalAt(at('2027-12-31T20:00:00')); assert.equal(c.id, 'countdown-2027'); assert.equal(C.countdownText(at('2027-12-31T20:00:00'), c).text, '2027 → 2028');
  assert.equal(C.festivalAt(at('2028-01-01T00:30:00'))?.id, 'countdown-2027'); assert.equal(x.name, '크리스마스'); assert.equal(x.shop.length, 12);
});

// 308 A 겨울방학 + N1 주차별 열림 · N2 절정 · 모임 날: January's festival, its pieces a week at a time, its last weekend's catches
test('겨울방학 1-02~01-31: 눈사람 · 눈싸움 · 섬 대회 도장, 가게는 주마다 열림(N1), 마지막 주말 절정 배수(N2), 이듬해도', () => {
  const F = require('../lib/island-festival'); const AE = require('../lib/island-admin-events');
  const w = C.festivalAt(at('2027-01-02T00:10:00')); assert.equal(w.id, 'winter-2027'); assert.equal(w.name, '겨울방학');
  assert.equal(C.festivalAt(at('2027-01-01T12:00:00')), null, '1-01 낮은 빈 날(카운트다운은 01시까지)'); assert.equal(C.festivalAt(at('2027-01-31T23:59:00')).id, 'winter-2027'); assert.equal(C.festivalAt(at('2027-02-01T00:00:00'))?.id === 'winter-2027', false);
  assert.deepEqual(Object.keys(w.tasks).sort(), ['islandContest', 'snowfight', 'snowman']);
  const early = at('2027-01-05T12:00:00'); const v = F.view(w, null, early); const sofa = v.shop.find((g) => g.id === 'xmas_check_sofa');
  assert.deepEqual([sofa.from, sofa.open], ['2027-01-09', false]); assert.equal(v.shop.find((g) => g.id === 'xmas_snow_globe').open, undefined, '첫 주 물건은 날짜 없음');
  assert.equal(F.buy(w, { stamps: 50 }, 'xmas_check_sofa', early).error, 'NOT_YET'); assert.ok(F.buy(w, { stamps: 50 }, 'xmas_check_sofa', at('2027-01-09T00:00:00')).good, '1-09부터');
  assert.equal(F.buy(w, { stamps: 50 }, 'title_winter', at('2027-01-22T23:59:00')).error, 'NOT_YET'); assert.equal(C.titleOf('title_event_winter').name, '겨울방학');
  assert.equal(v.peak.on, false); assert.equal(F.view(w, null, at('2027-01-30T12:00:00')).peak.on, true);
  const peak = C.peakEvents(at('2027-01-29T00:00:00')); assert.equal(peak.length, 3); assert.equal(C.peakEvents(at('2027-01-28T23:59:00')).length, 0); assert.equal(C.peakEvents(at('2027-02-01T00:00:00')).length, 0);
  assert.equal(AE.catchMult(peak, 'fish_rare', at('2027-01-30T12:00:00')), 1.5); assert.equal(AE.catchMult([...peak, { id: 'a', kind: 'catch', target: 'fish_rare', mult: 2, startAt: 0, endAt: at('2027-02-01T00:00:00') }], 'fish_rare', at('2027-01-30T12:00:00')), 2, '관리자 이벤트와 겹치면 큰 쪽');
  assert.equal(C.peakEvents(at('2027-01-30T12:00:00'), { 'winter-2027': { off: true } }).length, 0, '관리자가 행사를 끄면 절정도 꺼짐');
  assert.equal(C.festivalAt(at('2028-01-10T12:00:00')).id, 'winter-2028'); assert.equal(C.festivalAt(at('2028-01-10T12:00:00')).shop.find((g) => g.id === 'title_winter').from, '2028-01-16'); /* (493 A: 2028's ends 1-18) */
});

// 설날 (결정 230 A · 231 A · 234): February, 노을; the 섬 대회's stamp; the four pieces (assets 191) and the title a week at a time (N1);
// the holidays 2-06~09 its peak (N2); a year on its own id
test('설날 2-01~02-28: 노을 주최, 섬 대회 도장, 가게 주마다 열림(N1), 연휴 2-06~09 절정 배수(N2), 이듬해도', () => {
  const C = require('../public/plaza/island-calendar.js'); const F = require('../lib/island-festival.js'); const at = (s) => Date.parse(`${s}+09:00`); const ON = { 'seollal-2027': { off: false }, 'seollal-2028': { off: false } }; /* (310: off till the admin turns it on) */
  assert.equal(C.festivalAt(at('2027-02-07T12:00:00')), null, '켜기 전엔 없음');
  assert.equal(C.festivalAt(at('2027-01-31T23:59:00'))?.id, 'winter-2027'); const s = C.festivalAt(at('2027-02-01T00:00:00'), ON);
  assert.equal(s.id, 'seollal-2027'); assert.equal(s.host, '노을'); assert.equal(s.feastDay, '2027-02-07'); assert.equal(C.festivalAt(at('2027-02-28T23:59:00'), ON)?.id, 'seollal-2027'); assert.equal(C.festivalAt(at('2027-03-01T00:00:00'), ON), null);
  assert.deepEqual(Object.keys(s.tasks), ['yut', 'sebae', 'tteokguk', 'islandContest']); /* (344 A) */
  assert.deepEqual(s.shop.map((g) => [g.id, g.stamps, g.from || null]), [['seollal_bok_pouch', 8, null], ['seollal_kite_deco', 10, null], ['seollal_tteokguk_table', 14, '2027-02-08'], ['seollal_hanbok_rack', 16, '2027-02-08'], ['title_seollal', 20, '2027-02-15']]);
  for (const g of s.shop) assert.ok(g.kind === 'title' ? C.TITLES[g.title] : /^seollal_.*__plain$/.test(g.good), g.id);
  const early = at('2027-02-03T12:00:00'); assert.equal(F.buy(s, { stamps: 50 }, 'seollal_hanbok_rack', early).error, 'NOT_YET'); assert.ok(F.buy(s, { stamps: 50 }, 'seollal_hanbok_rack', at('2027-02-08T00:00:00')).good, '2-08부터');
  assert.ok(F.buy(s, { stamps: 50 }, 'seollal_bok_pouch', early).good, '첫 주부터');
  assert.equal(C.peakAt(at('2027-02-05T23:00:00'), ON), null); assert.equal(C.peakAt(at('2027-02-07T12:00:00'), ON)?.fest.id, 'seollal-2027'); assert.equal(C.peakAt(at('2027-02-10T00:30:00'), ON), null);
  assert.equal(C.FESTIVALS.find((f) => f.id === 'seollal-2028')?.start, '2028-01-19', '음력: 2028 설날은 따로(493 A)');
});

test('493 A: 2028 -- 겨울방학 1-02~1-18, 설날 1-19~2-29 (절정 1-25~27, 모임 1-26), still off till turned on', () => {
  const C = require('../public/plaza/island-calendar.js'); const at = (s) => Date.parse(`${s}+09:00`); const ON = { 'seollal-2028': { off: false } };
  assert.equal(C.festivalAt(at('2028-01-18T23:59:00'))?.id, 'winter-2028');
  const w = C.festivalAt(at('2028-01-10T12:00:00')); assert.equal(w.end, '2028-01-18'); assert.deepEqual([w.peak.from, w.peak.to], ['2028-01-15', '2028-01-16']);
  assert.ok(w.shop.every((g) => !g.from || g.from <= '2028-01-16'), '칭호도 끝나기 전에 열림');
  assert.equal(C.festivalAt(at('2028-01-19T12:00:00')), null, '켜기 전엔 꺼짐(310)');
  const s = C.festivalAt(at('2028-01-19T00:00:00'), ON); assert.equal(s.id, 'seollal-2028'); assert.equal(s.feastDay, '2028-01-26'); assert.equal(s.host, '노을');
  assert.deepEqual([s.peak.from, s.peak.to], ['2028-01-25', '2028-01-27']); assert.equal(C.festivalAt(at('2028-02-29T23:59:00'), ON)?.id, 'seollal-2028');
  assert.deepEqual(s.shop.map((g) => g.from || null), [null, null, '2028-01-26', '2028-01-26', '2028-02-02']);
  assert.ok(C.peakAt(at('2028-01-26T12:00:00'), ON)); assert.notEqual(C.festivalAt(at('2028-03-01T00:00:00'), ON)?.id, 'seollal-2028');
});
