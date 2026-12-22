'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { POOL, MISSIONS_PER_DAY, DAILY_REWARD_MIN, DAILY_REWARD_MAX, FIRST_WIN_REWARD, pickMissions, newDay, applyMatch, rewardKey, dayView, toastLines, missionById,
  LIFE_WEEK, WEEKLY, WEEKLY_BONUS, weekStart, weekEnd, newWeek, applyWeekMatch, weekView, weeklyToastLines } = require('../lib/missions');

// v1.7.20 daily mission rules (pure): the daily draw, progress from finished matches, once-only payouts,
// and the first-win bonus.

const A = 'guest:00000000-0000-4000-8000-00000000000a';
const B = 'guest:00000000-0000-4000-8000-00000000000b';
const C = 'guest:00000000-0000-4000-8000-00000000000c';
let matchNo = 0;
const match = (over = {}) => ({ matchId: `m${++matchNo}`, gameType: 'othello', result: 'win', soleWinner: true, clean: true, opponents: [B], ...over });
const dayWith = (ids) => { const doc = newDay(A, '2026-10-01'); doc.ids = ids; return doc; };

test('하루 3개: 하나는 섬 일, 상대가 있어야 하는 것은 하나까지, 유형이 모두 다르고, 합계 보상은 8,000~10,000P (574)', () => {
  assert.ok(POOL.length >= 20 && POOL.length <= 30, `풀 ${POOL.length}개`);
  assert.equal(new Set(POOL.map(mission => mission.id)).size, POOL.length, '미션 id는 유일');
  for (let i = 0; i < 6000; i += 1) {
    const ids = pickMissions(`guest:${i}`, `2026-10-${String(1 + (i % 28)).padStart(2, '0')}`);
    const defs = ids.map(missionById);
    const total = defs.reduce((sum, mission) => sum + mission.reward, 0);
    assert.equal(ids.length, MISSIONS_PER_DAY);
    assert.equal(new Set(defs.map(mission => mission.kind)).size, MISSIONS_PER_DAY, `${ids} 유형 중복`);
    assert.equal(defs.filter(mission => mission.kind === 'life').length, 1, `${ids} 섬 일 하나`);
    assert.ok(defs.filter(mission => !['life', 'play', 'variety', 'clean'].includes(mission.kind)).length <= 1, `${ids} 상대가 있어야 하는 것 2개 이상`);
    assert.ok(total >= DAILY_REWARD_MIN && total <= DAILY_REWARD_MAX, `${ids} 합계 ${total}`);
  }
});

test('같은 계정·날짜는 같은 미션, 날짜나 계정이 다르면 다르게 뽑힌다', () => {
  assert.deepEqual(pickMissions(A, '2026-10-01'), pickMissions(A, '2026-10-01'));
  const days = new Set(Array.from({ length: 30 }, (_, i) => pickMissions(A, `2026-11-${String(i + 1).padStart(2, '0')}`).join()));
  const people = new Set(Array.from({ length: 30 }, (_, i) => pickMissions(`guest:${i}`, '2026-10-01').join()));
  assert.ok(days.size > 8 && people.size > 8);
});

test('진행도: 정상 종료 판수·승수·서로 다른 게임·중도이탈 없는 완료·같은 상대 반복', () => {
  const doc = dayWith(['play3', 'win3', 'variety2']);
  let out = applyMatch(doc, match({ gameType: 'othello' }));
  assert.equal(out.changed, true);
  assert.deepEqual(out.progress.map(item => [item.id, item.after, item.target]), [['play3', 1, 3], ['win3', 1, 3], ['variety2', 1, 2]]);
  assert.deepEqual(out.rewards.map(item => item.reason), ['first_win'], '첫 승리만 지급, 미션은 아직');
  out = applyMatch(doc, match({ gameType: 'omok', result: 'loss', soleWinner: false }));
  assert.deepEqual(out.progress.map(item => [item.id, item.after]), [['play3', 2], ['variety2', 2]]);
  assert.deepEqual(out.rewards.map(item => [item.reason, item.id, item.amount]), [['daily_mission', 'variety2', 2_000]]);
  out = applyMatch(doc, match({ gameType: 'omok', result: 'win' }));
  assert.deepEqual(out.rewards.map(item => [item.id, item.amount]), [['play3', 3_000]], '3판째에 play3 완료');
  assert.equal(doc.counters.wins, 2);
  out = applyMatch(doc, match({ gameType: 'yut', result: 'win' }));
  assert.deepEqual(out.rewards.map(item => [item.id, item.amount]), [['win3', 4_000]], '3승째에 win3 완료');
  assert.equal(dayView(doc).doneCount, 3);
});

test('같은 판(match id)은 몇 번 들어와도 한 번만 반영되고 보상도 한 번만 나온다', () => {
  const doc = dayWith(['win1', 'play3', 'clean1']);
  const first = match();
  const one = applyMatch(doc, first);
  assert.deepEqual(one.rewards.map(item => item.id).sort(), ['clean1', 'first_win', 'win1']);
  for (let i = 0; i < 3; i += 1) assert.deepEqual(applyMatch(doc, first), { changed: false, rewards: [], progress: [] });
  assert.deepEqual([doc.counters.played, doc.counters.wins], [1, 1]);
});

test('중도이탈 없이 완료: 기권한 사람은 제외, 게임별·묶음 미션과 같은 상대 2판', () => {
  const resigner = dayWith(['clean1', 'board_win', 'rematch2']);
  const lost = applyMatch(resigner, match({ result: 'loss', soleWinner: false, clean: false }));
  assert.deepEqual(lost.rewards, [], '기권 패배는 clean1 미달, 보드 승 아님');
  const again = applyMatch(resigner, match({ gameType: 'omok' }));
  assert.deepEqual(again.rewards.map(item => item.id).sort(), ['board_win', 'clean1', 'first_win', 'rematch2'], '다시 한 판 이기면 완료, 같은 상대(B)와 2판 정상 완료도 함께');
  const multi = dayWith(['rematch2', 'play3', 'win1']);
  applyMatch(multi, match({ opponents: [B, C] }));
  applyMatch(multi, match({ opponents: [B, C] }));
  assert.deepEqual(multi.counters.opps, {}, '3인 이상 판은 같은 상대 반복으로 세지 않는다');
});

test('게임별 미션은 그 게임 종류만 센다', () => {
  const doc = dayWith(['halligalli_play', 'light_play', 'win1']);
  applyMatch(doc, match({ gameType: 'omok', result: 'loss', soleWinner: false }));
  assert.equal(dayView(doc).doneCount, 0);
  applyMatch(doc, match({ gameType: 'halligalli', result: 'draw', soleWinner: false }));
  assert.ok(doc.done.halligalli_play, '무승부도 정상 완료로 센다');
  applyMatch(doc, match({ gameType: 'bingo', result: 'loss', soleWinner: false }));
  assert.ok(doc.done.light_play);
  assert.equal(doc.done.win1, undefined, '승리가 없었으므로 미완료');
});

test('첫 승리 보너스: 하루 한 번, 단독 승리만, 미션과 동시에 받는다', () => {
  const doc = dayWith(['win1', 'play3', 'variety2']);
  assert.deepEqual(applyMatch(doc, match({ result: 'draw', soleWinner: false })).rewards, [], '무승부 제외');
  assert.deepEqual(applyMatch(doc, match({ result: 'win', soleWinner: false })).rewards.map(item => item.reason), ['daily_mission'], '공동승리는 미션(1승)만');
  const first = applyMatch(doc, match({ result: 'win', soleWinner: true }));
  assert.deepEqual(first.rewards.map(item => [item.reason, item.amount]), [['daily_mission', 3_000], ['first_win', FIRST_WIN_REWARD]], '3판째: play3와 첫 승리 동시');
  assert.deepEqual(applyMatch(doc, match({ result: 'win', soleWinner: true })).rewards, [], '이후 승리는 보너스 없음');
  assert.equal(dayView(doc).firstWin.done, true);
});

test('보상 키는 계정·날짜·미션마다 유일하고, 화면에는 완료 미션이 아래로 정렬된다', () => {
  const keys = new Set([
    rewardKey({ reason: 'daily_mission', id: 'play3' }, '2026-10-01', A), rewardKey({ reason: 'daily_mission', id: 'win1' }, '2026-10-01', A),
    rewardKey({ reason: 'daily_mission', id: 'play3' }, '2026-10-02', A), rewardKey({ reason: 'daily_mission', id: 'play3' }, '2026-10-01', B),
    rewardKey({ reason: 'first_win', id: 'first_win' }, '2026-10-01', A),
  ]);
  assert.equal(keys.size, 5);
  const doc = dayWith(['win1', 'play3', 'variety2']);
  applyMatch(doc, match({ result: 'loss', soleWinner: false, gameType: 'omok' }));
  applyMatch(doc, match({ result: 'loss', soleWinner: false, gameType: 'yut' }));
  const view = dayView(doc);
  assert.deepEqual(view.missions.map(item => item.id), ['win1', 'play3', 'variety2']);
  assert.deepEqual(view.missions.map(item => item.done), [false, false, true], '완료는 맨 아래');
  assert.equal(view.remainingReward, 3_000 + 3_000 + FIRST_WIN_REWARD);
  assert.deepEqual(Object.keys(view.missions[0]).sort(), ['done', 'id', 'progress', 'reward', 'target', 'title']);
});

test('574 섬 일: 물고기 3마리로 끝나고 보상은 한 번, 게임 판수와 첫 승리는 그대로 · 전에 뽑은 날(섬 일 없음)도 읽힘', () => {
  const doc = dayWith(['fish3', 'play3', 'win1']);
  const got = Array.from({ length: 5 }, () => applyMatch(doc, { life: 'fish' }));
  assert.deepEqual(got.map(r => r.rewards.map(x => [x.id, x.amount])), [[], [], [['fish3', 3_000]], [], []]);
  assert.deepEqual(dayView(doc).missions.map(m => [m.id, m.progress, m.done]), [['play3', 0, false], ['win1', 0, false], ['fish3', 3, true]]);
  assert.equal(doc.counters.played, 0); assert.equal(doc.firstWin, false); assert.deepEqual(doc.matches, []);
  const old = dayWith(['play3', 'win1', 'light_play']); delete old.counters.life;
  assert.deepEqual(applyMatch(old, { life: 'ore' }).rewards, []); assert.equal(dayView(old).total, 3);
});

test('575 주간 생활활동: 세 가지를 세 번씩에 한 번, 그 전 주는 세지 않고, 옛 보너스와 같은 키', () => {
  const doc = newWeek(LIFE_WEEK.from); const paid = [];
  const go = (kind, n) => { for (let i = 0; i < n; i += 1) paid.push(...applyWeekMatch(doc, { life: kind }).rewards); return weekView(doc).life; };
  assert.equal(go('fish', 9).progress, 1, '한 가지만 많이 해도 하나');
  assert.equal(go('errand', 2).progress, 1); assert.equal(go('bug', 3).progress, 2); assert.equal(paid.length, 0);
  assert.equal(weekView(doc).life.note, '낚시 3/3 · 곤충 3/3 · 채석 0/3 · 줍기 0/3 · 심부름 2/3');
  const before = weekView(doc).remainingReward; const done = go('errand', 1);
  assert.deepEqual([done.progress, done.target, done.done], [3, 3, true]); assert.equal(before - weekView(doc).remainingReward, 50_000);
  go('ore', 5); go('pick', 5); assert.equal(paid.length, 1);
  assert.equal(rewardKey(paid[0], '2027-01-06', A), `islandweek:${LIFE_WEEK.from}:${A}`); assert.deepEqual(weeklyToastLines({ rewards: paid }), ['주간 생활활동 +50,000P']);
  assert.equal(weekStart(LIFE_WEEK.from), LIFE_WEEK.from, '월요일부터');
  const old = newWeek('2026-12-21'); assert.equal(applyWeekMatch(old, { life: 'fish' }).changed, false); assert.equal(weekView(old).life, undefined);
});

test('방 안 토스트 문구: 진행도와 완료·첫 승리', () => {
  const doc = dayWith(['play3', 'win1', 'variety2']);
  applyMatch(doc, match({ result: 'loss', soleWinner: false, gameType: 'omok' }));
  const out = applyMatch(doc, match({ result: 'win', soleWinner: true, gameType: 'yut' }));
  assert.deepEqual(toastLines(out), ['게임 3판 2/3', '미션 완료 +3,000P · 1승', '미션 완료 +2,000P · 다른 게임 2종', '첫 승리 보너스 +5,000P']);
});

// ---- v1.7.20 weekly missions

test('주간 경계: 월요일 00:00 ~ 다음 월요일 00:00(Asia/Seoul 날짜 기준), 일요일은 이전 주', () => {
  assert.deepEqual(['2026-09-28', '2026-09-29', '2026-10-03', '2026-10-04', '2026-10-05', '2026-10-06', '2026-12-31', '2027-01-03', '2027-01-04'].map(weekStart),
    ['2026-09-28', '2026-09-28', '2026-09-28', '2026-09-28', '2026-10-05', '2026-10-05', '2026-12-28', '2026-12-28', '2027-01-04']);
  assert.equal(weekEnd('2026-09-28'), '2026-10-05');
  assert.equal(weekEnd('2026-12-28'), '2027-01-04');
});

test('주간 미션: 3개(20판·10승·5종)와 모두 완료 보너스, 총 보상 30,000P(하루 접속이 필요한 조건 없음)', () => {
  assert.deepEqual(WEEKLY.map(item => [item.id, item.target, item.reward]), [['weekly_play20', 20, 9_000], ['weekly_win10', 10, 9_000], ['weekly_variety5', 5, 7_000]]);
  assert.equal(WEEKLY.reduce((sum, item) => sum + item.reward, 0) + WEEKLY_BONUS.reward, 30_000);
  const doc = newWeek('2026-09-28');
  const types = ['omok', 'othello', 'yut', 'bingo', 'dots'];
  const paid = [];
  for (let i = 0; i < 20; i += 1) { // 한 번에 몰아서 플레이해도(주말 몰아치기) 달성된다
    const out = applyWeekMatch(doc, match({ gameType: types[i % 5], result: i < 10 ? 'win' : 'loss', soleWinner: i < 10 }));
    paid.push(...out.rewards.map(item => [item.id, item.amount]));
  }
  assert.deepEqual(paid.map(([id]) => id), ['weekly_variety5', 'weekly_win10', 'weekly_play20', 'weekly_all'], '달성한 순서대로 지급, 모두 완료 보너스는 마지막');
  assert.equal(paid.reduce((sum, [, amount]) => sum + amount, 0), 30_000);
  const view = weekView(doc);
  assert.deepEqual([view.doneCount, view.bonus.done, view.remainingReward, view.resetsOn], [3, true, 0, '2026-10-05']);
  assert.deepEqual(applyWeekMatch(doc, match({ result: 'win' })).rewards, [], '이미 모두 받은 뒤에는 더 지급하지 않는다');
});

test('주간 미션: 같은 판은 한 번만, 무승부는 판수만, 보상 키는 주·미션·계정마다 유일', () => {
  const doc = newWeek('2026-09-28');
  const first = match({ result: 'draw', soleWinner: false });
  applyWeekMatch(doc, first);
  assert.deepEqual(applyWeekMatch(doc, first), { changed: false, rewards: [], progress: [] });
  assert.deepEqual([doc.counters.played, doc.counters.wins], [1, 0]);
  const reward = { reason: 'weekly_mission', id: 'weekly_win10', week: '2026-09-28' };
  assert.equal(rewardKey(reward, '2026-10-01', A), `weekly:2026-09-28:weekly_win10:${A}`);
  assert.notEqual(rewardKey(reward, '2026-10-01', A), rewardKey({ ...reward, week: '2026-10-05' }, '2026-10-06', A), '다음 주는 새 키');
  assert.notEqual(rewardKey(reward, '2026-10-01', A), rewardKey({ ...reward, id: 'weekly_play20' }, '2026-10-01', A));
  const out = applyWeekMatch(newWeek('2026-09-28'), match());
  assert.deepEqual(weeklyToastLines(out), [], '진행만으로는 방 안에 알리지 않는다');
  const finishing = newWeek('2026-09-28');
  finishing.counters = { played: 19, wins: 9, games: ['omok', 'yut', 'bingo', 'dots'] };
  const done = applyWeekMatch(finishing, match({ gameType: 'othello' }));
  assert.deepEqual(weeklyToastLines(done), ['주간 미션 완료 +9,000P · 주간 20판', '주간 미션 완료 +9,000P · 주간 10승', '주간 미션 완료 +7,000P · 주간 5종', '주간 미션 모두 완료 +5,000P']);
});

test('v1.7.34 마라톤 제거: 새로 뽑는 미션에는 없고, 이미 받은 날의 마라톤 미션은 그대로 읽히고 진행된다', () => {
  const { RETIRED } = require('../lib/missions');
  assert.ok(RETIRED.has('marathon_play')); assert.ok(RETIRED.has('cityking_play'), '449 랜드킹 준비 중'); assert.ok(!RETIRED.has('pandemic_play'), '449 팬데믹은 그대로');
  for (let i = 0; i < 3000; i += 1) { const ids = pickMissions(`guest:k${i}`, '2026-10-01'); assert.ok(!ids.includes('marathon_play') && !ids.includes('cityking_play'), `seed ${i}`); }
  const doc = newDay('guest:old', '2026-10-01');
  doc.ids = ['play3', 'win1', 'marathon_play']; // a day dealt before the removal
  const view = dayView(doc);
  assert.deepEqual(view.missions.map(m => m.id), ['play3', 'win1', 'marathon_play']);
  const done = applyMatch(doc, { matchId: 'm1', gameType: 'marathon', won: false, clean: true, opponents: [] });
  assert.ok(done.changed);
});

// G-포인트 (검토 2026-10-26): a friendly two-player game counts for the same opponent twice a day at most
test('친선 판: 같은 상대와는 하루 2판까지만 미션·첫 승에 셈(내기·다른 상대는 그대로)', () => {
  const doc = dayWith(['play3', 'win3', 'variety2']);
  const friendly = (over) => applyMatch(doc, match({ friendly: true, result: 'loss', soleWinner: false, ...over }));
  friendly(); friendly();
  assert.equal(doc.counters.played, 2);
  const third = friendly({ result: 'win', soleWinner: true });
  assert.deepEqual([third.changed, third.capped, third.rewards, doc.counters.played, doc.counters.wins, doc.firstWin], [true, true, [], 2, 0, false]);
  // (C3 ⑤) the same capped game seen again: still capped, so the store leaves the week alone
  const again = applyMatch(doc, match({ matchId: doc.capped[0], friendly: true, result: 'win', soleWinner: true }));
  assert.deepEqual([again.changed, again.capped], [false, true]);
  assert.equal(applyMatch(doc, match({ friendly: true, opponents: [C] })).capped, undefined, '다른 상대는 셈');
  assert.equal(applyMatch(doc, match({ result: 'loss', soleWinner: false })).capped, undefined, '내기 판은 셈');
  assert.equal(doc.counters.played, 4);
});
