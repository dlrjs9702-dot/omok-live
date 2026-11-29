'use strict';
// 448 달무리 사목 ② AI (결정 114 A): every level plays a game to its end, each move one the rules take (pushes too), 쉬움 takes a
// win in one and keeps from a loss in one, 어려움 answers within a second
const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('../lib/games/orbit4.js');

let seed = 7; const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
function play(a, b) {
  const g = G.create(); G.start(g); let pushes = 0; let worst = 0;
  while (g.status === 'playing') {
    const lv = g.turn === 'black' ? a : b; const t = Date.now(); const m = G.aiPick(g, g.turn, lv, rnd); if (lv === 'hard') worst = Math.max(worst, Date.now() - t);
    assert.ok(m, 'a move while playing');
    const v = G.applyMove(g, m.x, m.y, g.turn, null, m.push ? { push: m.push } : null); assert.ok(v.legal, JSON.stringify(m)); if (m.push) pushes += 1;
  }
  return { g, pushes, worst };
}

test('448 달무리 사목 AI: 쉬움 · 보통 · 어려움 모두 끝까지, 규칙에 맞는 수만(밀기 포함), 어려움 한 수 1초 안', () => {
  let pushes = 0;
  for (const [a, b] of [['easy', 'easy'], ['easy', 'normal'], ['normal', 'easy'], ['normal', 'normal']]) for (let i = 0; i < 4; i += 1) { const r = play(a, b); assert.ok(['finished', 'draw'].includes(r.g.status)); pushes += r.pushes; }
  assert.ok(pushes > 0, 'pushes played');
  const h = play('hard', 'normal'); assert.ok(['finished', 'draw'].includes(h.g.status)); assert.ok(h.worst < 1000, `hard ${h.worst} ms`);
  assert.equal(G.aiPick({ ...G.create(), status: 'finished' }, 'black'), null);
});

test('448 달무리 사목 AI: 이길 수 있으면 이기고, 쉬움도 바로 지는 수는 피함', () => {
  const put = (g, m, c) => { const s = { ...g, moves: [] }; G.applyMove(s, m.x, m.y, c, null, m.push ? { push: m.push } : null); return s; };
  const winsNow = (g, c) => G.aiMoves(g, c).some((m) => put(g, m, c).winner === c);
  /* (random games till the side to move has a win in one -- the rings' turn makes these hard to set by hand) */
  let at = null; let saved = null;
  for (let i = 0; i < 400 && !(at && saved); i += 1) {
    const g = G.create(); G.start(g);
    while (g.status === 'playing') {
      if (!at && winsNow(g, g.turn)) at = { ...g, moves: [] };
      if (!saved && G.aiMoves(g, g.turn).some((m) => { const s = put(g, m, g.turn); return s.status === 'playing' && winsNow(s, s.turn); }) && G.aiMoves(g, g.turn).some((m) => { const s = put(g, m, g.turn); return s.status === 'playing' && !winsNow(s, s.turn); })) saved = { ...g, moves: [] };
      const ms = G.aiMoves(g, g.turn); const m = ms[Math.floor(rnd() * ms.length)]; G.applyMove(g, m.x, m.y, g.turn, null, m.push ? { push: m.push } : null);
    }
  }
  assert.ok(at && saved, 'positions found');
  for (const lv of ['easy', 'normal', 'hard']) assert.equal(put(at, G.aiPick(at, at.turn, lv, rnd), at.turn).winner, at.turn, `${lv} takes the win`);
  /* (a move that lets the other win next exists, and one that does not: 쉬움 takes one that does not) */
  for (let k = 0; k < 5; k += 1) { const s = put(saved, G.aiPick(saved, saved.turn, 'easy', rnd), saved.turn); assert.ok(s.status !== 'playing' || !winsNow(s, s.turn), 'easy keeps the other from winning next'); }
  /* (the worker's flat board: a pick, the beads left counted from it) */
  const flat = at.board.flat().map((v) => (v === 'black' ? 1 : v === 'white' ? 2 : 0)); const fm = G.aiFromFlat(flat, at.turn === 'black' ? 1 : 2, 'normal');
  assert.equal(put(at, fm, at.turn).winner, at.turn);
});
