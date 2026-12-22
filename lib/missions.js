'use strict';

// v1.7.16 daily missions + first-win bonus (pure rules, no storage). Three missions per account and
// Asia/Seoul day are chosen by the server from POOL (deterministically from account + date, then kept in
// the stored day document), progress comes only from finished matches the server recorded, and a mission
// pays as soon as its target is reached (no claim button). The stores (lib/point-store.js) persist the
// day document and write the ledger rows; this file decides what changed and what is owed.

const crypto = require('node:crypto');

const MISSIONS_PER_DAY = 3;
const DAILY_REWARD_MIN = 8_000;
const DAILY_REWARD_MAX = 10_000;
const FIRST_WIN_REWARD = 5_000;
const FIRST_WIN_TITLE = '첫 승리 보너스';

const BOARD_WIN = ['omok', 'othello', 'connect4', 'orbit4']; /* (달무리 사목 -- 결정 59-7 A) */
const LIGHT_PLAY = ['yut', 'dots', 'bingo'];

const games = (c, types) => types.reduce((sum, type) => sum + (c.perGame[type]?.played || 0), 0);
const wins = (c, types) => types.reduce((sum, type) => sum + (c.perGame[type]?.wins || 0), 0);

// 574 A: one of the day's three is always the island's own, done alone (counted by recordMissionMatch({ life })).
const LIFE_DAILY = [
  { id: 'fish3', kind: 'life', tier: 'life', title: '물고기 3마리 낚기', short: '물고기 3마리', target: 3, reward: 3_000, measure: c => c.life?.fish || 0 },
  { id: 'ore3', kind: 'life', tier: 'life', title: '광석 3번 캐기', short: '광석 3번', target: 3, reward: 3_000, measure: c => c.life?.ore || 0 },
  { id: 'errand1', kind: 'life', tier: 'life', title: '주민 심부름 1개', short: '심부름 1개', target: 1, reward: 3_000, measure: c => c.life?.errand || 0 },
];
const ALONE = new Set(['life', 'play', 'variety', 'clean']); // the kinds a solo game or the island can finish; any other needs an opponent

// kind: two missions of the same kind never share a day. tier 'cond' missions need something specific
// (a game, the same opponent twice), so at most one is dealt per day.
const POOL = [
  ...LIFE_DAILY,
  { id: 'play3', kind: 'play', tier: 'base', title: '아무 게임 3판 정상 종료', short: '게임 3판', target: 3, reward: 3_000, measure: c => c.played },
  { id: 'play5', kind: 'play', tier: 'base', title: '아무 게임 5판 정상 종료', short: '게임 5판', target: 5, reward: 4_000, measure: c => c.played },
  { id: 'win1', kind: 'win', tier: 'base', title: '오늘 1승', short: '1승', target: 1, reward: 3_000, measure: c => c.wins },
  { id: 'win3', kind: 'win', tier: 'base', title: '오늘 3승', short: '3승', target: 3, reward: 4_000, measure: c => c.wins },
  { id: 'variety2', kind: 'variety', tier: 'base', title: '서로 다른 게임 2종 플레이', short: '다른 게임 2종', target: 2, reward: 2_000, measure: c => c.games.length },
  { id: 'variety3', kind: 'variety', tier: 'base', title: '서로 다른 게임 3종 플레이', short: '다른 게임 3종', target: 3, reward: 3_000, measure: c => c.games.length },
  { id: 'clean1', kind: 'clean', tier: 'base', title: '중도이탈 없이 게임 1판 완료', short: '이탈 없이 완료', target: 1, reward: 2_000, measure: c => c.clean },
  { id: 'rematch2', kind: 'rematch', tier: 'cond', title: '같은 상대와 2판 정상 완료', short: '같은 상대 2판', target: 2, reward: 2_000, measure: c => Math.max(0, ...Object.values(c.opps)) },
  { id: 'board_win', kind: 'game', tier: 'cond', title: '오목·오델로·사목 중 하나 1승', short: '보드 1승', target: 1, reward: 3_000, measure: c => wins(c, BOARD_WIN) },
  { id: 'light_play', kind: 'game', tier: 'cond', title: '윷놀이·점과 상자·빙고 중 하나 1판 완료', short: '1판 완료', target: 1, reward: 2_500, measure: c => games(c, LIGHT_PLAY) },
  ...[
    ['omok2v2', '오목 2vs2 1판 완료', 2_500], ['halligalli', '할리갈리 1판 완료', 2_500], ['baseball', '숫자야구 1판 완료', 2_000],
    ['davinci', '다빈치 코드 1판 완료', 2_500], ['pictionary', '그림 맞히기 1판 완료', 2_500], ['twentyquestions', '스무고개 1판 완료', 2_500],
    ['liar', '라이어게임 1판 완료', 2_500], ['oldmaid', '도둑잡기 1판 완료', 2_500], ['cityking', '랜드킹 1판 완료', 2_500],
    ['marathon', '마라톤 1판 완료', 2_500], ['gostop', '고스톱·맞고 1판 완료', 2_500], ['pandemic', '팬데믹 1판 완료', 2_500],
  ].map(([type, title, reward]) => ({ id: `${type}_play`, kind: 'game', tier: 'cond', title, short: '1판 완료', target: 1, reward, measure: c => games(c, [type]) })),
];
const BY_ID = new Map(POOL.map(mission => [mission.id, mission]));
// v1.7.34: missions of a removed game are no longer drawn, but stay defined so a day already dealt with one still reads.
const RETIRED = new Set(['marathon_play', 'cityking_play']); /* (449: 랜드킹 준비 중 -- 마라톤처럼 안 뽑음) */
const DRAWABLE = POOL.filter(mission => !RETIRED.has(mission.id));

function rng(seedText) { // mulberry32 seeded from a hash: the same account and day always draw the same three
  let a = crypto.createHash('sha256').update(seedText).digest().readUInt32LE(0);
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Three missions of different kinds: one of the island's, at most one that needs an opponent (574 A), total reward within the daily target.
function pickMissions(userId, date) {
  const random = rng(`${userId}|${date}`);
  for (let attempt = 0; attempt < 500; attempt += 1) {
    const chosen = [LIFE_DAILY[Math.floor(random() * LIFE_DAILY.length)]];
    const pool = DRAWABLE.slice();
    while (chosen.length < MISSIONS_PER_DAY && pool.length) {
      const [mission] = pool.splice(Math.floor(random() * pool.length), 1);
      if (chosen.some(item => item.kind === mission.kind || (!ALONE.has(item.kind) && !ALONE.has(mission.kind)))) continue;
      chosen.push(mission);
    }
    const total = chosen.reduce((sum, mission) => sum + mission.reward, 0);
    if (chosen.length === MISSIONS_PER_DAY && total >= DAILY_REWARD_MIN && total <= DAILY_REWARD_MAX) {
      return chosen.map(mission => mission.id);
    }
  }
  return ['fish3', 'play3', 'win1']; // unreachable in practice (every seed is covered by a test); a valid fixed day
}

function newDay(userId, date) {
  return { date, ids: pickMissions(userId, date), counters: { played: 0, wins: 0, clean: 0, games: [], perGame: {}, opps: {} }, done: {}, firstWin: false, matches: [] };
}

// Replace only unfinished retired assignments; keep counters, paid rewards and the original id history.
function migrateRetired(doc) {
  if (!doc?.ids) return false;
  let changed = false;
  doc.ids = doc.ids.map(id => {
    if (!RETIRED.has(id) || doc.done[id]) return id;
    const old = BY_ID.get(id);
    const choices = DRAWABLE.filter(m => m.kind === old.kind && m.reward === old.reward && !doc.ids.includes(m.id));
    const replacement = choices.find(m => m.measure(doc.counters) < m.target) || choices[0];
    if (!replacement) return id;
    (doc.replaced ||= {})[id] = replacement.id;
    changed = true;
    return replacement.id;
  });
  return changed;
}

function progressOf(doc) {
  return Object.fromEntries(doc.ids.map(id => [id, BY_ID.get(id).measure(doc.counters)]));
}

// input: { life: 'fish' } (an island activity), or { matchId, gameType, result: 'win'|'loss'|'draw', soleWinner, clean, opponents: [accountId] }.
// Mutates `doc` (a copy owned by the caller) and returns what changed: `rewards` are owed exactly once
// (the store also keys each ledger row), `progress` lists the missions that moved, for the room toast.
// G-포인트 (검토 2026-10-26): a friendly game takes no entry, so two accounts could play each other for the day's missions
// -- a friendly two-player game past the FRIENDLY_PAIR_MAX-th with the same opponent that day counts for nothing (daily,
// weekly or first win; `capped`, so the store skips the week too)
const FRIENDLY_PAIR_MAX = 2;
function applyMatch(doc, input, at = new Date().toISOString()) {
  // (C3 ⑤: a capped game seen again stays capped -- or the store would count its week)
  if (doc.matches.includes(input.matchId)) return { changed: false, rewards: [], progress: [], ...((doc.capped || []).includes(input.matchId) ? { capped: true } : {}) };
  const c = doc.counters;
  if (input.friendly && input.opponents.length === 1 && (c.opps[input.opponents[0]] || 0) >= FRIENDLY_PAIR_MAX) {
    doc.matches = [...doc.matches, input.matchId].slice(-100); doc.capped = [...(doc.capped || []), input.matchId].slice(-100);
    return { changed: true, rewards: [], progress: [], capped: true };
  }
  const before = progressOf(doc);
  if (input.life) { c.life ||= {}; c.life[input.life] = (c.life[input.life] || 0) + 1; } // (574: an island activity -- no game played)
  else {
    c.played += 1;
    if (input.result === 'win') c.wins += 1;
    if (input.clean) c.clean += 1;
    if (!c.games.includes(input.gameType)) c.games.push(input.gameType);
    const game = c.perGame[input.gameType] ||= { played: 0, wins: 0 };
    game.played += 1;
    if (input.result === 'win') game.wins += 1;
    if (input.opponents.length === 1) c.opps[input.opponents[0]] = (c.opps[input.opponents[0]] || 0) + 1; // a two-player contest
    doc.matches = [...doc.matches, input.matchId].slice(-100);
  }
  const after = progressOf(doc);
  const rewards = [];
  const progress = [];
  for (const id of doc.ids) {
    const mission = BY_ID.get(id);
    const value = Math.min(after[id], mission.target);
    if (value === Math.min(before[id], mission.target) && !(value >= mission.target && !doc.done[id])) continue;
    const completed = value >= mission.target && !doc.done[id];
    if (completed) { doc.done[id] = at; rewards.push({ reason: 'daily_mission', id, title: mission.title, amount: mission.reward }); }
    progress.push({ id, short: mission.short, title: mission.title, before: Math.min(before[id], mission.target), after: value, target: mission.target, reward: mission.reward, completed });
  }
  // Only a sole winner earns it: a draw or a shared win (team game) is not a "first win" by default.
  if (input.result === 'win' && input.soleWinner && !doc.firstWin) {
    doc.firstWin = at;
    rewards.push({ reason: 'first_win', id: 'first_win', title: FIRST_WIN_TITLE, amount: FIRST_WIN_REWARD });
  }
  return { changed: true, rewards, progress };
}

// v1.7.18 weekly missions: fixed for everyone, Monday 00:00 to the next Monday 00:00 (Asia/Seoul). They count
// the same normal finished matches as the daily missions, but only totals, so a weekend binge is enough (no
// condition needs a login on a particular day). Each pays on completion; finishing all three adds a bonus.
const WEEKLY = [
  { id: 'weekly_play20', title: '주간 20판 정상 완료', short: '주간 20판', target: 20, reward: 9_000, measure: c => c.played },
  { id: 'weekly_win10', title: '주간 10승', short: '주간 10승', target: 10, reward: 9_000, measure: c => c.wins },
  { id: 'weekly_variety5', title: '주간 서로 다른 게임 5종 플레이', short: '주간 5종', target: 5, reward: 7_000, measure: c => c.games.length },
];
const WEEKLY_BONUS = { id: 'weekly_all', title: '주간 미션 모두 완료', reward: 5_000 };
const WEEKLY_BY_ID = new Map(WEEKLY.map(mission => [mission.id, mission]));
const DAY_MS = 86_400_000;
// 575 A 주간 생활활동: from the week of `from`, `goal` of these kinds done `times` times each pay `reward`, once a week. (The weeks before
// it: ten activities of any kind, #lifeActivity in lib/point-store.js.)
const LIFE_WEEK = { from: (process.env.NODE_ENV === 'test' && process.env.LIFE_WEEK_FROM) || '2027-01-04', kinds: { fish: '낚시', bug: '곤충', ore: '채석', pick: '줍기', errand: '심부름' }, times: 3, goal: 3, reward: 50_000, title: '주간 생활활동' };

// `date` is an Asia/Seoul calendar date (YYYY-MM-DD, see kstDate); the week starts on its Monday.
function weekStart(date) {
  const day = new Date(`${date}T00:00:00Z`);
  return new Date(day.getTime() - ((day.getUTCDay() + 6) % 7) * DAY_MS).toISOString().slice(0, 10);
}
function weekEnd(start) { return new Date(new Date(`${start}T00:00:00Z`).getTime() + 7 * DAY_MS).toISOString().slice(0, 10); }

function newWeek(start) {
  return { week: start, counters: { played: 0, wins: 0, games: [] }, done: {}, all: false, matches: [] };
}

function weekProgress(doc) { return Object.fromEntries(WEEKLY.map(mission => [mission.id, mission.measure(doc.counters)])); }

const lifeKindsDone = (doc) => Object.keys(LIFE_WEEK.kinds).filter(kind => (doc.life?.[kind] || 0) >= LIFE_WEEK.times).length;
function applyWeekLife(doc, kind, at) {
  if (doc.week < LIFE_WEEK.from || doc.lifePaid) return { changed: false, rewards: [], progress: [] };
  doc.life ||= {}; doc.life[kind] = (doc.life[kind] || 0) + 1;
  if (lifeKindsDone(doc) < LIFE_WEEK.goal) return { changed: true, rewards: [], progress: [] };
  doc.lifePaid = at;
  return { changed: true, rewards: [{ reason: 'island_week_bonus', id: 'life', title: LIFE_WEEK.title, amount: LIFE_WEEK.reward, week: doc.week }], progress: [] };
}

// Same input as applyMatch. Mutates `doc`; rewards carry `week` so their ledger key is unique per week.
function applyWeekMatch(doc, input, at = new Date().toISOString()) {
  if (input.life) return applyWeekLife(doc, input.life, at);
  if (doc.matches.includes(input.matchId)) return { changed: false, rewards: [], progress: [] };
  const before = weekProgress(doc);
  const c = doc.counters;
  c.played += 1;
  if (input.result === 'win') c.wins += 1;
  if (!c.games.includes(input.gameType)) c.games.push(input.gameType);
  doc.matches = [...doc.matches, input.matchId].slice(-100);
  const after = weekProgress(doc);
  const rewards = [];
  const progress = [];
  for (const mission of WEEKLY) {
    const value = Math.min(after[mission.id], mission.target);
    if (value === Math.min(before[mission.id], mission.target)) continue;
    const completed = value >= mission.target && !doc.done[mission.id];
    if (completed) { doc.done[mission.id] = at; rewards.push({ reason: 'weekly_mission', id: mission.id, title: mission.title, amount: mission.reward, week: doc.week }); }
    progress.push({ id: mission.id, short: mission.short, title: mission.title, before: Math.min(before[mission.id], mission.target), after: value, target: mission.target, reward: mission.reward, completed });
  }
  if (!doc.all && WEEKLY.every(mission => doc.done[mission.id])) {
    doc.all = at;
    rewards.push({ reason: 'weekly_mission', id: WEEKLY_BONUS.id, title: WEEKLY_BONUS.title, amount: WEEKLY_BONUS.reward, week: doc.week });
  }
  return { changed: true, rewards, progress };
}

function weekView(doc) {
  const progress = weekProgress(doc);
  const missions = WEEKLY.map(mission => ({ id: mission.id, title: mission.title, progress: Math.min(progress[mission.id], mission.target), target: mission.target, reward: mission.reward, done: Boolean(doc.done[mission.id]) }))
    .sort((a, b) => Number(a.done) - Number(b.done));
  const bonus = { title: WEEKLY_BONUS.title, reward: WEEKLY_BONUS.reward, done: Boolean(doc.all) };
  const life = doc.week < LIFE_WEEK.from ? null : { title: '생활활동 세 가지를 세 번씩', reward: LIFE_WEEK.reward, progress: Math.min(lifeKindsDone(doc), LIFE_WEEK.goal), target: LIFE_WEEK.goal, done: Boolean(doc.lifePaid), counts: { ...doc.life },
    note: Object.entries(LIFE_WEEK.kinds).map(([kind, name]) => `${name} ${Math.min(doc.life?.[kind] || 0, LIFE_WEEK.times)}/${LIFE_WEEK.times}`).join(' · ') };
  const remaining = missions.filter(item => !item.done).reduce((sum, item) => sum + item.reward, 0) + (bonus.done ? 0 : WEEKLY_BONUS.reward) + (life && !life.done ? life.reward : 0);
  return { week: doc.week, resetsOn: weekEnd(doc.week), missions, bonus, ...(life ? { life } : {}), doneCount: missions.filter(item => item.done).length, total: missions.length, remainingReward: remaining };
}

// Ledger idempotency key / settlement id: one payout per account and day + mission (weekly: week + mission).
function rewardKey(reward, date, userId) {
  if (reward.reason === 'island_week_bonus') return `islandweek:${reward.week}:${userId}`; // (the old ten-activity bonus's own key: never both in a week)
  if (reward.week) return `weekly:${reward.week}:${reward.id}:${userId}`;
  return reward.reason === 'first_win' ? `first_win:${date}:${userId}` : `mission:${date}:${reward.id}:${userId}`;
}

// What the lobby shows: completed missions sink to the bottom, nothing about other accounts.
function dayView(doc) {
  const progress = progressOf(doc);
  const missions = doc.ids.map(id => {
    const mission = BY_ID.get(id);
    return { id, title: mission.title, progress: Math.min(progress[id], mission.target), target: mission.target, reward: mission.reward, done: Boolean(doc.done[id]) };
  }).sort((a, b) => Number(a.done) - Number(b.done));
  const firstWin = { title: FIRST_WIN_TITLE, reward: FIRST_WIN_REWARD, done: Boolean(doc.firstWin) };
  const remaining = missions.filter(item => !item.done).reduce((sum, item) => sum + item.reward, 0) + (firstWin.done ? 0 : FIRST_WIN_REWARD);
  return { date: doc.date, missions, firstWin, doneCount: missions.filter(item => item.done).length, total: missions.length, remainingReward: remaining };
}

// Short lines for the in-room toast: `게임 3판 2/3`, `미션 완료 +3,000P`.
function toastLines({ progress, rewards }) {
  const money = amount => `+${Number(amount).toLocaleString('ko-KR')}P`;
  const lines = [];
  for (const item of progress) lines.push(item.completed ? `미션 완료 ${money(item.reward)} · ${item.short}` : `${item.short} ${item.after}/${item.target}`);
  if (rewards.some(item => item.reason === 'first_win')) lines.push(`${FIRST_WIN_TITLE} ${money(FIRST_WIN_REWARD)}`);
  return lines.slice(0, 4);
}

// Weekly progress only announces completions in the room (a line per match would be noise).
function weeklyToastLines({ rewards }) {
  const money = amount => `+${Number(amount).toLocaleString('ko-KR')}P`;
  return rewards.filter(item => item.week)
    .map(item => item.reason === 'island_week_bonus' ? `${LIFE_WEEK.title} ${money(item.amount)}` : item.id === WEEKLY_BONUS.id ? `주간 미션 모두 완료 ${money(item.amount)}` : `주간 미션 완료 ${money(item.amount)} · ${WEEKLY_BY_ID.get(item.id).short}`);
}

module.exports = { LIFE_WEEK, RETIRED, migrateRetired, WEEKLY, WEEKLY_BONUS, weekStart, weekEnd, newWeek, applyWeekMatch, weekView, weeklyToastLines, POOL, MISSIONS_PER_DAY, DAILY_REWARD_MIN, DAILY_REWARD_MAX, FIRST_WIN_REWARD, FIRST_WIN_TITLE, pickMissions, newDay, applyMatch, rewardKey, dayView, toastLines, missionById: id => BY_ID.get(id) };
