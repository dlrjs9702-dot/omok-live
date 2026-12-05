'use strict';
// 1.10.457 게임관 별 3개 (notes gamehall-stars-prep-20261130, 사용자 결정 133~139 A): each of the 19 solo games (기록의 탑's; 영웅전 · AI 대전 not) three
// stars -- bronze · silver · gold -- from my own records, kept as the records are (an old record counts the first time it is looked at):
//   score games: on the board's level, bronze the old reward floor (`paid`) or one proper run, silver · gold about 55% · 80% of the all-time best read
//   once (11-30, the 05:30 backup; a time game ÷ 0.55 · ÷ 0.8) and fixed here; no-record games from their scale (to read again once played)
//   clear games: a level cleared a star (easy · normal · hard; 지뢰 초 · 중 · 고급; 카드놀이 · 프리셀 easy, hard, hard three times)
// A record too fast to trust (오늘의 문제 · 카드 below their least time) gives none. The stars gathered -- 10 · 25 · 40 -- a title and a yard decor
// once each (no points)
const PuzzleDaily = require('./puzzle-daily');
const Cards = require('./cards');
const SoloRanking = require('../public/solo-ranking');

// [bronze, silver, gold] on the board level; `low`: a time in ms, the less the better
const SCORE = Object.freeze({
  whack: [100, 363, 528], colorfind: [5, 19, 28], rhythm: [3000, 12606, 18336], stairs: [30, 229, 333],
  spider: [1, 607, 883] /* (2 people: 사람 적음 -- a record is a clear, so any) */,
  reaction: { low: true, at: [400, 300, 206] }, numbers: { low: true, at: [30000, 13487, 9273] },
  /* (no record yet, 11-30: from the game's own scale -- read again once played) */
  apple10: [10, 88, 128] /* (160 the most: 55% · 80%) */, blockpuzzle: [50, 300, 800], watermelon: [30, 500, 1200], slide: { low: true, at: [300000, 120000, 60000] },
  /* (1.10.460 H2: from the share's 30-day best -- 총알 피하기 보통 400 points, 질주 레이싱 보통 44.65 s -- 55% · 80%; bronze 10 s survived / any finish) */
  bullets: [100, 220, 320], racing: { low: true, at: [400000, 81182, 55813] },
});
const CLEAR = Object.freeze({
  minesweeper: ['beginner', 'intermediate', 'expert'], sudoku: ['easy', 'normal', 'hard'], nonogram: ['easy', 'normal', 'hard'], hashi: ['easy', 'normal', 'hard'],
  circuit: ['easy', 'normal', 'hard'], lightup: ['easy', 'normal', 'hard'], klondike: ['easy', 'hard', 'hard3'], freecell: ['easy', 'hard', 'hard3'],
});
const GAMES = Object.freeze(SoloRanking.GAMES.map((g) => g.id).filter((id) => SCORE[id] || CLEAR[id]));
const TIERS = Object.freeze([
  Object.freeze({ at: 10, title: 'title_star_1', name: '별 줍는 사람', decor: 'yard_starlight_lamp__plain' }),
  Object.freeze({ at: 25, title: 'title_star_2', name: '별을 모으는 사람', decor: 'yard_starlight_arch__plain' }),
  Object.freeze({ at: 40, title: 'title_star_3', name: '별빛 수집가', decor: 'yard_starlight_tower__plain' }),
]);
const PUZZLES = new Set(['sudoku', 'nonogram', 'hashi', 'circuit', 'lightup']);
// a clear on that level one to trust (not 「너무 빠름」)
function fair(game, level, rec) {
  if (!rec || !(rec.clears > 0)) return false;
  if (PUZZLES.has(game)) return rec.best >= (PuzzleDaily.MIN_MS[level] || 0);
  if (game === 'klondike' || game === 'freecell') return rec.best >= Cards.MIN_MS;
  return true;
}
// a game's stars (0..3) from my records { level: { best, clears } }
function starsOf(game, levels = {}) {
  const sc = SCORE[game];
  if (sc) {
    const rec = levels[SoloRanking.BY_ID[game].board]; if (!rec) return 0; const v = rec.best;
    return Array.isArray(sc) ? sc.filter((t) => v >= t).length : sc.at.filter((t) => v > 0 && v <= t).length;
  }
  const steps = CLEAR[game]; if (!steps) return 0;
  return steps.filter((s) => (s === 'hard3' ? fair(game, 'hard', levels.hard) && levels.hard.clears >= 3 : fair(game, s, levels[s]))).length;
}
// every game's stars and the sum, from soloRecords' { game: { level: { best, clears } } }
function starsAll(records = {}) { const games = Object.fromEntries(GAMES.map((g) => [g, starsOf(g, records[g])])); return { games, total: Object.values(games).reduce((n, s) => n + s, 0), max: GAMES.length * 3 }; }
// the tiers reached by a total
const tiersAt = (total) => TIERS.filter((t) => total >= t.at);

module.exports = { SCORE, CLEAR, GAMES, TIERS, starsOf, starsAll, tiersAt, fairRec: fair };

if (require.main === module) {
  const assert = require('node:assert/strict');
  assert.equal(GAMES.length, 21); assert.ok(!GAMES.includes('herosurv')); /* (460: + 총알 피하기 · 질주 레이싱) */
  assert.deepEqual([starsOf('whack', { normal: { best: 99, clears: 1 } }), starsOf('whack', { normal: { best: 400, clears: 1 } }), starsOf('whack', { hard: { best: 900, clears: 1 } }), starsOf('whack', { normal: { best: 600, clears: 1 } })], [0, 2, 0, 3]);
  assert.deepEqual([starsOf('reaction', { normal: { best: 450, clears: 1 } }), starsOf('reaction', { normal: { best: 250, clears: 1 } }), starsOf('reaction', { normal: { best: 200, clears: 1 } })], [0, 2, 3]);
  assert.equal(starsOf('sudoku', { easy: { best: 20000, clears: 1 }, normal: { best: 10000, clears: 1 }, hard: { best: 90000, clears: 1 } }), 2, '너무 빠름 보통은 별 없음');
  assert.deepEqual([starsOf('klondike', { easy: { best: 200000, clears: 1 }, hard: { best: 300000, clears: 2 } }), starsOf('klondike', { easy: { best: 200000, clears: 1 }, hard: { best: 300000, clears: 3 } })], [2, 3]);
  assert.equal(starsOf('minesweeper', { beginner: { best: 5000, clears: 1 }, expert: { best: 99000, clears: 1 } }), 2);
  const all = starsAll({ whack: { normal: { best: 600, clears: 1 } } }); assert.deepEqual([all.total, all.max], [3, 63]); assert.deepEqual(tiersAt(25).map((t) => t.at), [10, 25]);
  console.log('solo-stars ok');
}
