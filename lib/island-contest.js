'use strict';

// A4 섬 대회, every day from v1.10.241 (IDEAS #future-weekend-contest, 사용자 시행 결정 2026-10-18): at a set time everyone on the island competes
// in the event; 1st~3rd and every entrant are rewarded, and the winner stands before the 게임관 until the next contest.
// v1.10.241 (사용자 「대회를 매일매일 하는걸로 하자 매일 14시」, gamecenter-notes docs/v241-bundle-20261104.md 2): every day at
// 14:00 Seoul for 30 minutes (the administrator may change the time and length), the day's event in turn (id contest_d<day>).
// v1.10.238 문제 기록 1103 7 (사용자 「잡초, 낚시는 빼고 게임에서 혼자 하는 게임으로 대회 성적 기록하는 걸로」, gamecenter-notes
// docs/issue-log-review-20261103.md 7): the events are the game hall's solo games the server checks itself -- the 순발력
// rounds (lib/reflex.js judge) and the card games (Cards.replay of a deal the server made) -- one level for everyone, the
// card games one deal for everyone (the contest's seed); only a round opened at the 대청마당 대회 천막 counts.
// ponytail: 지뢰찾기 and the puzzles are not in the turn yet (their boards are not one for all); add them with a seeded board.
const KINDS = Object.freeze({
  whack: Object.freeze({ name: '두더지 잡기 대회', set: 'reflex', level: 'normal', higher: true, unit: '점', how: '한 판 최고 점수' }),
  klondike: Object.freeze({ name: '카드놀이 대회', set: 'cards', level: 'easy', higher: false, unit: 'ms', how: '모두 같은 패 · 가장 빨리 다 맞추기' }),
  colorfind: Object.freeze({ name: '다른 색 찾기 대회', set: 'reflex', level: 'normal', higher: true, unit: '점', how: '한 판 최고 점수' }),
  rhythm: Object.freeze({ name: '비트 탭 대회', set: 'reflex', level: 'normal', higher: true, unit: '점', how: '한 판 최고 점수' }),
  freecell: Object.freeze({ name: '프리셀 대회', set: 'cards', level: 'easy', higher: false, unit: 'ms', how: '모두 같은 패 · 가장 빨리 다 맞추기' }),
  stairs: Object.freeze({ name: '하늘 계단 대회', set: 'reflex', level: 'normal', higher: true, unit: '칸', how: '한 판 최고 칸 수' }),
  numbers: Object.freeze({ name: '숫자 터치 대회', set: 'reflex', level: 'normal', higher: false, unit: 'ms', how: '가장 빠른 기록' }),
  spider: Object.freeze({ name: '스파이더 대회', set: 'cards', level: 'easy', higher: true, unit: '점', how: '모두 같은 패 · 다 맞춘 점수' }),
  reaction: Object.freeze({ name: '반응속도 대회', set: 'reflex', level: 'normal', higher: false, unit: 'ms', how: '가장 빠른 기록' }),
  /* 479 (결정 228 B): the game hall's popular four -- the same server check as the rest (lib/reflex.js judge: each game's points a second, the race's least time) */
  apple10: Object.freeze({ name: '사과 게임 대회', set: 'scored', level: 'normal', higher: true, unit: '점', how: '한 판 최고 점수' }),
  bullets: Object.freeze({ name: '총알 피하기 대회', set: 'reflex', level: 'normal', higher: true, unit: '점', how: '한 판 최고 점수' }),
  watermelon: Object.freeze({ name: '수박 만들기 대회', set: 'scored', level: 'normal', higher: true, unit: '점', how: '한 판 최고 점수' }),
  racing: Object.freeze({ name: '질주 레이싱 대회', set: 'reflex', level: 'normal', higher: false, unit: 'ms', how: '3바퀴 가장 빠른 기록' }),
});
const ORDER = Object.freeze(['whack', 'klondike', 'colorfind', 'rhythm', 'freecell', 'stairs', 'numbers', 'spider', 'reaction', 'apple10', 'bullets', 'watermelon', 'racing']);
const DEFAULT = Object.freeze({ hour: 14, minute: 0, minutes: 30, enabled: true, hour2: 21 }); // (every day, Seoul; 1.10.454 결정 120 A: again at 21:00 -- `hour2`, null for one)
const REWARDS = Object.freeze({ 1: 30000, 2: 15000, 3: 8000, join: 1000 });
const MIN_ENTRANTS = 3; // fewer, no places and no statue -- 479 (결정 228 B) the one entrant still gets REWARDS.join, a small 격려금; 498 A: under three, each entrant that and no places (4~5 who come apart: a contest, not a share-out)
const NOTICE_MS = 10 * 60 * 1000;
const TENT_AFTER_MS = 30 * 60 * 1000; // (가락 at the tent from the notice till half an hour after the end: the results)
const WALK_AHEAD_MS = 15 * 60 * 1000; /* 대회 순위 (notes docs/contest-results-20261110.md 2): 가락 sets off this long before the notice, walking there */
const KST = 9 * 3600 * 1000; const DAY = 86400000;
const EPOCH = Date.parse('2026-10-05T00:00:00+09:00'); // the days are counted from here (the event turns)

// the administrator's settings; `kinds` holds a chosen event for a day ({ [day]: kind }), the turn otherwise
function config(raw) {
  const c = { ...DEFAULT, ...(raw || {}) };
  const ok = Number.isInteger(c.hour) && c.hour >= 0 && c.hour <= 23 && Number.isInteger(c.minute) && c.minute >= 0 && c.minute <= 59 && Number.isInteger(c.minutes) && c.minutes >= 10 && c.minutes <= 120;
  const kinds = Object.fromEntries(Object.entries(c.kinds && typeof c.kinds === 'object' ? c.kinds : {}).filter(([d, k]) => /^\d+e?$/.test(d) && KINDS[k]));
  const base = ok ? { hour: c.hour, minute: c.minute, minutes: c.minutes, enabled: c.enabled !== false } : { ...DEFAULT };
  /* (454: the evening's -- at least its tent's half hour after the first ends, the same day; else none) */
  const h2 = c.hour2 === undefined ? DEFAULT.hour2 : c.hour2;
  const hour2 = Number.isInteger(h2) && h2 <= 23 && h2 * 60 >= base.hour * 60 + base.minute + base.minutes + TENT_AFTER_MS / 60000 ? h2 : null;
  return { ...base, hour2, kinds, allDay: c.allDay !== false };
}
/* (479 review.mjs P3: the longer turn from 2026-12-10 -- day 66 -- on; the days before keep the nine, so what was told for them stays) */
const ORDER_9 = ORDER.slice(0, 9); const NEW_TURN_DAY = 66;
const turnOf = (day, evening = false) => { const L = day < NEW_TURN_DAY ? ORDER_9 : ORDER; const d = day + (evening ? Math.floor(L.length / 2) : 0); return L[((d % L.length) + L.length) % L.length]; }; /* (the evening's event: the turn half way round from the afternoon's) */
/* 498 A (사용자 12-19): the whole day one contest -- 06:00 to 22:00 Seoul, each one's best of the day, the ranking once at night (its end).
   On unless an administrator saves allDay: false (then the old times: hour · minutes, and 21:00) */
const ALL_DAY = Object.freeze({ hour: 6, minutes: 16 * 60 });
// a day's contests (00:00 Seoul to the next): 14:00 `contest_d<day>`, and 21:00 `contest_d<day>e` (1.10.454 결정 120 A) -- { id, day, kind, start, end }
function contestsOfDay(day, c) {
  if (c.allDay) { const one = { id: `contest_d${day}`, day, kind: c.kinds[day] || turnOf(day), start: EPOCH + day * DAY + ALL_DAY.hour * 3600000 }; one.end = one.start + ALL_DAY.minutes * 60000; return [one]; }
  const at = (h) => EPOCH + day * DAY + h * 3600000 + c.minute * 60000;
  const one = { id: `contest_d${day}`, day, kind: c.kinds[day] || turnOf(day), start: at(c.hour) }; one.end = one.start + c.minutes * 60000;
  if (c.hour2 == null) return [one];
  const two = { id: `contest_d${day}e`, day, kind: c.kinds[`${day}e`] || turnOf(day, true), start: at(c.hour2) }; two.end = two.start + c.minutes * 60000;
  return [one, two];
}
// the contests from the day before to the day after the one containing ms, in time order
const around = (ms, c) => { const day = Math.floor((ms - EPOCH) / DAY); return [day - 1, day, day + 1].flatMap((d) => contestsOfDay(d, c)); };
// the first contest of the day containing ms (the test clock's)
function dayContest(ms, cfg) { const c = config(cfg); return contestsOfDay(Math.floor((ms - EPOCH) / DAY), c)[0]; }
const shown = (k) => ({ ...k, name: KINDS[k.kind].name, how: KINDS[k.kind].how, unit: KINDS[k.kind].unit, game: k.kind, set: KINDS[k.kind].set, level: KINDS[k.kind].level, higher: KINDS[k.kind].higher });
// where the island is: 'soon' (10 min before), 'live', 'done' (after, that day), 'off'; the day before's stays the one till
// its tent comes down half an hour after its end -- a late start running past midnight too (Codex 10판 P3); `next`: the
// next contest not yet begun (the bar's 「내일 14:00 · ○○ 대회」)
function phaseAt(ms, cfg) {
  const c = config(cfg); const list = around(ms, c); const k = list.find((x) => ms < x.end + TENT_AFTER_MS); /* (454: the one on, or its tent still up, else the next) */
  const phase = !c.enabled ? 'off' : ms >= k.start && ms < k.end ? 'live' : ms >= k.start - NOTICE_MS && ms < k.start ? 'soon' : ms >= k.end ? 'done' : 'off';
  const nx = list.find((x) => x.start > ms);
  /* (대회 순위: `stands` -- the tent up all day while contests are on; `duty` -- 가락 on his way there or at it, back after) */
  return { ...shown(k), phase, stands: c.enabled, duty: c.enabled && ms >= k.start - NOTICE_MS - WALK_AHEAD_MS && ms < k.end + TENT_AFTER_MS, tent: phase === 'soon' || phase === 'live' || (phase === 'done' && ms < k.end + TENT_AFTER_MS), next: c.enabled ? { id: nx.id, start: nx.start, kind: nx.kind, name: KINDS[nx.kind].name } : null };
}
// the next contest not yet begun (the administrator may choose its event)
const nextContest = (ms, cfg) => around(ms, config(cfg)).find((x) => x.start > ms);
// the latest contest already over, to be settled once -- or null when contests are off
function lastEnded(ms, cfg) {
  const c = config(cfg); if (!c.enabled) return null; const e = around(ms, c).filter((x) => x.end <= ms).pop();
  return e ? { ...shown(e), phase: 'done' } : null;
}
// one entrant's record after a round: the best of them (a higher score, or a shorter time)
const merge = (kind, before, value) => (before == null ? value : KINDS[kind].higher ? Math.max(before, value) : Math.min(before, value));
// the ranking: the better first, then who got there first
const rank = (rows, kind) => [...rows].sort((a, b) => (KINDS[kind]?.higher === false ? a.score - b.score : b.score - a.score) || a.at - b.at);
// 대회 순위: the kept boards -- this one first (once), those ended in the last 7 days after it, 14 at most
const HISTORY_MS = 7 * DAY;
const keepHistory = (list, entry, now) => [entry, ...(Array.isArray(list) ? list : []).filter((h) => h.id !== entry.id && h.end > now - HISTORY_MS)].slice(0, 14);
// a card contest's one deal for everyone (from its id: the same after a restart)
function seedOf(id) { let h = 2166136261; for (const ch of `contest-seed|${id}`) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; } return h >>> 0; }

module.exports = { KINDS, ORDER, ALL_DAY, DEFAULT, REWARDS, MIN_ENTRANTS, NOTICE_MS, TENT_AFTER_MS, WALK_AHEAD_MS, HISTORY_MS, keepHistory, config, dayContest, nextContest, phaseAt, lastEnded, merge, rank, seedOf };

if (require.main === module) {
  /* (the old timed contests: allDay off; 498 A's own lines at the end) */
  const T = (c) => ({ allDay: false, ...(c || {}) }); const phaseAtT = (t, c) => phaseAt(t, T(c)); const lastEndedT = (t, c) => lastEnded(t, T(c)); const nextContestT = (t, c) => nextContest(t, T(c)); const dayContestT = (t, c) => dayContest(t, T(c));
  const assert = require('node:assert/strict');
  const at = (t) => Date.parse(`${t}+09:00`);
  const p = phaseAtT(at('2026-11-05T14:10:00')); assert.equal(p.phase, 'live'); assert.equal(p.tent, true); assert.match(p.id, /^contest_d\d+$/);
  assert.equal(phaseAtT(at('2026-11-05T13:55:00')).phase, 'soon'); assert.equal(phaseAtT(at('2026-11-05T13:49:00')).tent, false); assert.equal(phaseAtT(at('2026-11-05T13:49:00')).phase, 'off');
  assert.equal(phaseAtT(at('2026-11-05T14:45:00')).phase, 'done'); assert.equal(phaseAtT(at('2026-11-05T14:55:00')).tent, true); assert.equal(phaseAtT(at('2026-11-05T15:00:00')).tent, false);
  // every day: the next day's at 14:00 too, its event the next in turn; the bar's next after today's
  const q = phaseAtT(at('2026-11-06T14:05:00')); assert.equal(q.phase, 'live'); assert.equal(q.id, `contest_d${p.day + 1}`);
  assert.equal(phaseAtT(at('2026-11-05T09:00:00')).next.id, p.id);
  /* (1.10.454 결정 120 A: again at 21:00 -- its own id, another event, its own soon · live · done · tent; then tomorrow's 14:00 next) */
  const ev = phaseAtT(at('2026-11-05T21:10:00')); assert.deepEqual([ev.phase, ev.id, ev.tent], ['live', `contest_d${p.day}e`, true]); assert.notEqual(ev.kind, p.kind);
  assert.equal(phaseAtT(at('2026-11-05T16:00:00')).next.id, ev.id); assert.equal(phaseAtT(at('2026-11-05T16:00:00')).phase, 'off'); assert.equal(phaseAtT(at('2026-11-05T20:55:00')).phase, 'soon');
  assert.equal(phaseAtT(at('2026-11-05T21:45:00')).phase, 'done'); assert.equal(phaseAtT(at('2026-11-05T22:10:00')).next.id, q.id); assert.equal(lastEndedT(at('2026-11-05T22:10:00')).id, ev.id);
  assert.equal(nextContestT(at('2026-11-05T14:10:00')).id, ev.id); assert.equal(config({ hour2: null }).hour2, null); assert.equal(config({ hour: 20, minute: 30 }).hour2, null, '첫 대회 천막이 걷히기 전이면 저녁 없음');
  assert.equal(phaseAtT(at('2026-11-05T21:10:00'), { kinds: { [`${p.day}e`]: 'spider' } }).kind, 'spider');
  assert.deepEqual(new Set(ORDER.map((_, d) => phaseAtT(at('2026-12-10T14:10:00') + d * DAY).kind)).size, ORDER.length); assert.deepEqual(new Set([0, 1, 2, 3, 4, 5, 6, 7, 8].map((d) => phaseAtT(at('2026-11-05T14:10:00') + d * DAY).kind)).size, 9); /* (479: the nine before 12-10, the thirteen from it) */
  assert.ok(!KINDS.fish && !KINDS.weed); assert.ok(ORDER.every((k) => ['reflex', 'scored', 'cards'].includes(KINDS[k].set)));
  assert.equal(phaseAtT(at('2026-11-05T14:10:00'), { kinds: { [p.day]: 'spider' } }).kind, 'spider'); assert.equal(config({ kinds: { 3: 'fish', x: 'whack' } }).kinds[3], undefined);
  assert.equal(nextContestT(at('2026-11-05T10:00:00')).id, p.id);
  // a late start past midnight: live past 00:00, its tent till half an hour after its end (Codex 10판 P3)
  const late = { hour: 23, minute: 50, minutes: 20 }; const lp = phaseAtT(at('2026-11-06T00:05:00'), late);
  assert.equal(lp.phase, 'live'); assert.equal(lp.id, dayContestT(at('2026-11-05T12:00:00'), late).id);
  const after = phaseAtT(at('2026-11-06T00:20:00'), late); assert.equal(after.phase, 'done'); assert.equal(after.tent, true); assert.equal(after.id, lp.id);
  assert.equal(lastEndedT(at('2026-11-06T00:20:00'), late).id, lp.id); assert.equal(lastEndedT(at('2026-11-05T15:00:00')).id, p.id);
  assert.equal(merge('whack', 400, 300), 400); assert.equal(merge('klondike', 90000, 120000), 90000); assert.equal(merge('reaction', null, 250), 250);
  assert.deepEqual(rank([{ score: 9, at: 1 }, { score: 5, at: 2 }], 'numbers').map((r) => r.score), [5, 9]);
  assert.equal(seedOf('contest_d3'), seedOf('contest_d3')); assert.notEqual(seedOf('contest_d3'), seedOf('contest_d4'));
  assert.equal(config({ hour: 30 }).hour, 14); assert.equal(phaseAtT(at('2026-11-05T14:10:00'), { enabled: false }).phase, 'off');
  /* 대회 순위: the tent all day (contests on), 가락's duty from 13:35 (15 min before the notice) till 15:00 */
  assert.equal(phaseAtT(at('2026-11-05T09:00:00')).stands, true); assert.equal(phaseAtT(at('2026-11-05T09:00:00'), { enabled: false }).stands, false);
  assert.equal(phaseAtT(at('2026-11-05T13:34:00')).duty, false); assert.equal(phaseAtT(at('2026-11-05T13:35:00')).duty, true); assert.equal(phaseAtT(at('2026-11-05T13:40:00')).tent, false);
  assert.equal(phaseAtT(at('2026-11-05T14:59:00')).duty, true); assert.equal(phaseAtT(at('2026-11-05T15:00:00')).duty, false); assert.equal(phaseAtT(at('2026-11-05T13:40:00'), { enabled: false }).duty, false);
  assert.equal(phaseAtT(at('2026-11-05T09:10:00'), { hour: 9, minute: 30, minutes: 20 }).duty, true); /* (an administrator's time: his walk goes with it) */
  /* the kept boards: the new first, the same id once, past 7 days gone, 14 at most */
  const now = at('2026-11-10T15:00:00'); const old = [{ id: 'd9', end: now - 2 * DAY }, { id: 'd8', end: now - 7 * DAY - 1 }, { id: 'd10', end: now - DAY }];
  assert.deepEqual(keepHistory(old, { id: 'd10', end: now - 60000 }, now).map((h) => h.id), ['d10', 'd9']); assert.deepEqual(keepHistory(null, { id: 'x', end: now }, now).map((h) => h.id), ['x']);
  assert.equal(keepHistory(Array.from({ length: 20 }, (_, i) => ({ id: `k${i}`, end: now - i * 3600000 })), { id: 'new', end: now }, now).length, 14);
  /* 498 A: all day by default -- 06:00 to 22:00, one id a day, settled after 22:00 */
  const d = phaseAt(at('2026-12-20T09:00:00')); assert.deepEqual([d.phase, d.id.endsWith('e')], ['live', false]); assert.equal(phaseAt(at('2026-12-20T21:59:00')).phase, 'live');
  assert.equal(phaseAt(at('2026-12-20T22:05:00')).phase, 'done'); assert.equal(lastEnded(at('2026-12-20T22:05:00')).id, d.id); assert.equal(phaseAt(at('2026-12-20T05:55:00')).phase, 'soon');
  assert.equal(config({ hour: 14, minute: 0, minutes: 30, hour2: 21 }).allDay, true, '저장된 옛 설정도 하루 종일'); assert.equal(MIN_ENTRANTS, 3);
  console.log('island-contest ok', p.id, p.kind);
}
