'use strict';

// 달무리 사목 (notes docs/orbit-4-plan-20261122.md, 사용자 결정 57 A · 59): a 4x4 board of two rings -- the outer twelve cells and the inner four.
// A turn: (optionally) one of the other's beads pushed to an empty cell beside it (across or up/down only), one of mine placed on an empty cell,
// then both rings turn one step the same way (counter-clockwise on the screen). Four in a row -- across, down or corner to corner -- counts only
// after the turn: whoever has a line then wins (both: a draw), even when it was the other who turned. Eight beads each; a full board turns up to
// five times more, the first line then winning, none a draw. The server does all of it: the client sends the cell and the push.
const N = 4;
const BEADS = 8;
const EXTRA_TURNS = 5;
// the rings in clockwise order on the screen (x right, y down): a bead steps to the one before it -- counter-clockwise
const OUTER = [[0, 0], [1, 0], [2, 0], [3, 0], [3, 1], [3, 2], [3, 3], [2, 3], [1, 3], [0, 3], [0, 2], [0, 1]];
const INNER = [[1, 1], [2, 1], [2, 2], [1, 2]];
const LINES = [
  ...Array.from({ length: N }, (_, y) => Array.from({ length: N }, (__, x) => [x, y])),
  ...Array.from({ length: N }, (_, x) => Array.from({ length: N }, (__, y) => [x, y])),
  Array.from({ length: N }, (_, k) => [k, k]),
  Array.from({ length: N }, (_, k) => [N - 1 - k, k]),
];

const metadata = {
  id: 'orbit4',
  name: '달무리 사목',
  size: N,
  rules: '4×4 달무리 판. 달 구슬 선공, 별 구슬 후공, 한 사람 8개. 내 차례에 상대 구슬 하나를 옆(가로·세로) 빈칸으로 한 칸 밀 수 있고(안 해도 돼요), 빈칸에 내 구슬을 놓으면 바깥 고리와 안쪽 고리가 함께 한 칸씩 돌아요. 돈 뒤에 가로·세로·대각선으로 4개가 이어진 쪽이 이기고, 둘 다 이어지면 무승부예요. 판이 다 차면 5번 더 돌리며 먼저 이어진 쪽이 이기고, 끝까지 없으면 무승부예요.',
};

function create() {
  return {
    size: N,
    board: Array.from({ length: N }, () => Array(N).fill(null)),
    turn: 'black',
    status: 'selecting',
    winner: null,
    winningLine: null,
    winningLines: null,
    left: { black: BEADS, white: BEADS },
    moves: [],
    round: 1,
  };
}

function start(game) {
  game.status = 'playing';
  game.turn = 'black';
}

function reset(game) {
  const round = Number(game.round || 1) + 1;
  Object.assign(game, create(), { round });
}

const inBounds = (x, y) => Number.isInteger(x) && Number.isInteger(y) && x >= 0 && x < N && y >= 0 && y < N;
const other = (c) => (c === 'black' ? 'white' : 'black');

// both rings one step counter-clockwise (a new board)
function turned(board) {
  const next = board.map((row) => row.slice());
  for (const ring of [OUTER, INNER]) ring.forEach(([x, y], i) => { const [px, py] = ring[(i + ring.length - 1) % ring.length]; next[py][px] = board[y][x]; });
  return next;
}

// every full line of one colour on the board
function linesOf(board, color) {
  return LINES.filter((line) => line.every(([x, y]) => board[y][x] === color));
}

function moveError(reason) {
  if (reason === 'out-of-bounds') return '판 안의 칸을 골라 주세요.';
  if (reason === 'occupied') return '이미 구슬이 있는 칸이에요. 빈칸을 골라 주세요.';
  if (reason === 'no-beads') return '놓을 구슬이 남지 않았어요.';
  if (reason === 'push-own') return '상대 구슬만 밀 수 있어요.';
  if (reason === 'push-far') return '구슬은 가로·세로로 바로 옆 빈칸에만 밀 수 있어요.';
  if (reason === 'push-first') return '아직 밀 상대 구슬이 없어요.';
  return '그 자리에는 둘 수 없어요.';
}

// the push read from the move's body: { from: [x, y], to: [x, y] } or nothing
function readPush(body) {
  const p = body?.push; if (!p) return null;
  const from = Array.isArray(p.from) ? p.from.map(Number) : null; const to = Array.isArray(p.to) ? p.to.map(Number) : null;
  return from && to ? { from, to } : { bad: true };
}

function applyMove(game, x, y, color, at, body = null) {
  if (!inBounds(x, y)) return { legal: false, reason: 'out-of-bounds' };
  if (!(game.left?.[color] > 0)) return { legal: false, reason: 'no-beads' };
  const push = readPush(body); const board = game.board.map((row) => row.slice());
  if (push) {
    if (push.bad || !inBounds(push.from[0], push.from[1]) || !inBounds(push.to[0], push.to[1])) return { legal: false, reason: 'out-of-bounds' };
    const [fx, fy] = push.from; const [tx, ty] = push.to;
    if (board[fy][fx] !== other(color)) return { legal: false, reason: game.moves.length ? 'push-own' : 'push-first' };
    if (Math.abs(fx - tx) + Math.abs(fy - ty) !== 1 || board[ty][tx]) return { legal: false, reason: 'push-far' };
    board[ty][tx] = board[fy][fx]; board[fy][fx] = null;
  }
  if (board[y][x]) return { legal: false, reason: 'occupied' };
  board[y][x] = color;
  // the turn, then the lines; a full board turns again (up to five) till one shows
  let now = turned(board); let turns = 1;
  let mine = linesOf(now, color); let theirs = linesOf(now, other(color));
  const placed = game.left.black + game.left.white - 1 === 0;
  while (placed && !mine.length && !theirs.length && turns < 1 + EXTRA_TURNS) { now = turned(now); turns += 1; mine = linesOf(now, color); theirs = linesOf(now, other(color)); }
  game.board = now; game.left = { ...game.left, [color]: game.left[color] - 1 };
  game.moves.push({ x, y, color, at, push: push ? { from: push.from, to: push.to } : null, turns });
  if (mine.length && theirs.length) Object.assign(game, { status: 'draw', winner: null, winningLine: mine[0], winningLines: [...mine, ...theirs], turn: null });
  else if (mine.length || theirs.length) { const w = mine.length ? color : other(color); const ls = mine.length ? mine : theirs; Object.assign(game, { status: 'finished', winner: w, winningLine: ls[0], winningLines: ls, turn: null }); }
  else if (placed) Object.assign(game, { status: 'draw', winner: null, winningLine: null, winningLines: null, turn: null });
  else game.turn = other(color);
  return { legal: true, x, y, turns, finished: game.status === 'finished' || game.status === 'draw' };
}

// the moves a seat could make now (the cells it may place on; a push's own check is in applyMove)
function legalCells(game) {
  if (game.status !== 'playing') return [];
  const out = []; for (let y = 0; y < N; y += 1) for (let x = 0; x < N; x += 1) if (!game.board[y][x]) out.push([x, y]); return out;
}

function publicState(game) {
  return {
    size: N,
    rows: N,
    board: game.board,
    turn: game.turn,
    status: game.status,
    winner: game.winner,
    winningLine: game.winningLine,
    winningLines: game.winningLines || null,
    left: game.left,
    moveCount: game.moves.length,
    lastMove: game.moves.at(-1) || null,
    round: game.round,
    legalMoves: legalCells(game),
    legalColumns: [],
    scores: null,
    lastPass: null,
    paused: Boolean(game.paused), disconnectedSeats: game.disconnectedSeats || [],
    endReason: game.endReason || null, disconnectedAtEnd: game.disconnectedAtEnd || [],
  };
}

// 448 달무리 사목 ② AI (결정 114 A): the game room's 「상대: AI」, played with this file's own applyMove on copies -- 쉬움 wins now, else
// keeps from losing next, else any; 보통 looks two plies; 어려움 four, alpha-beta, a time cap. A move: a cell and maybe a push.
const AI_MS = { easy: 0, normal: 400, hard: 900 };
const AI_DEPTH = { easy: 1, normal: 2, hard: 4 };
const W = [0, 1, 4, 20, 0];
const copyOf = (g) => ({ board: g.board, left: g.left, moves: [], status: 'playing', turn: g.turn });
function aiMoves(g, color) {
  const out = []; const op = other(color); const pushes = [null];
  for (let y = 0; y < N; y += 1) for (let x = 0; x < N; x += 1) if (g.board[y][x] === op) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const tx = x + dx; const ty = y + dy; if (inBounds(tx, ty) && !g.board[ty][tx]) pushes.push({ from: [x, y], to: [tx, ty] }); }
  for (const push of pushes) for (let y = 0; y < N; y += 1) for (let x = 0; x < N; x += 1) {
    const empty = push ? (x === push.from[0] && y === push.from[1]) || (!g.board[y][x] && !(x === push.to[0] && y === push.to[1])) : !g.board[y][x];
    if (empty) out.push({ x, y, push });
  }
  return out;
}
function aiPlay(g, m, color) { const s = copyOf(g); const v = applyMove(s, m.x, m.y, color, null, m.push ? { push: m.push } : null); if (!v.legal) throw new Error(`orbit4 ai illegal ${JSON.stringify(m)}`); return s; }
const ended = (s, color, depth) => (s.status === 'finished' ? (s.winner === color ? 1e5 + depth : -1e5 - depth) : s.status === 'draw' ? 0 : null);
function aiEval(board, color) {
  let v = 0; for (const b of [board, turned(board)]) for (const line of LINES) { let me = 0; let op = 0; for (const [x, y] of line) { const c = b[y][x]; if (c === color) me += 1; else if (c) op += 1; } if (!op) v += W[me]; else if (!me) v -= W[op]; }
  return v;
}
const AI_STOP = {};
function aiNega(g, color, depth, a, b, until) {
  if (until && Date.now() > until) throw AI_STOP;
  let best = -Infinity; const ms = aiMoves(g, color);
  const kids = ms.map((m) => { const s = aiPlay(g, m, color); const e = ended(s, color, depth); return { s, e, h: e ?? aiEval(s.board, color) }; });
  kids.sort((p, q) => q.h - p.h);
  for (const k of kids) {
    const v = k.e ?? (depth <= 1 ? k.h : -aiNega(k.s, other(color), depth - 1, -b, -a, until));
    if (v > best) best = v; if (v > a) a = v; if (a >= b) break;
  }
  return best === -Infinity ? 0 : best;
}
function aiPick(game, color, level = 'normal', rnd = Math.random) {
  if (game.status !== 'playing' || game.turn !== color) return null;
  const ms = aiMoves(game, color); if (!ms.length) return null; const any = (list) => list[Math.floor(rnd() * list.length)];
  const op = other(color); const kids = ms.map((m) => ({ m, s: aiPlay(game, m, color) }));
  if (level === 'easy') {
    const win = kids.filter((k) => k.s.status === 'finished' && k.s.winner === color); if (win.length) return any(win).m;
    const safe = kids.filter((k) => k.s.status === 'playing' && !aiMoves(k.s, op).some((r) => { const t = aiPlay(k.s, r, op); return t.status === 'finished' && t.winner === op; }));
    const notLost = kids.filter((k) => !(k.s.status === 'finished' && k.s.winner === op));
    return any(safe.length ? safe : notLost.length ? notLost : kids).m;
  }
  const until = Date.now() + AI_MS[level]; const maxDepth = AI_DEPTH[level] || 2; let pick = kids;
  for (let d = 1; d <= maxDepth; d += 1) {
    try {
      const scored = []; let a = -Infinity;
      for (const k of pick.map((p) => p.k || p)) {
        const e = ended(k.s, color, d); let v = e ?? (d === 1 ? aiEval(k.s.board, color) : -aiNega(k.s, op, d - 1, -Infinity, -a, d > 1 ? until : 0));
        /* (461 Codex P2-18: cut off at the best so far, its value only a bound (≤ it) -- searched again in full, so the ties drawn from are true ties) */
        if (e == null && d > 1 && v === a && Number.isFinite(a)) v = -aiNega(k.s, op, d - 1, -Infinity, Infinity, until);
        scored.push({ k, v }); if (v > a) a = v;
      }
      scored.sort((p, q) => q.v - p.v); pick = scored; aiPick.depth = d;
    } catch (e) { if (e !== AI_STOP) throw e; break; }
  }
  const top = pick[0].v; return any(pick.filter((p) => p.v === top)).k.m;
}
// the worker's board: flat, row by row, 0 · 1 the first (달) · 2 the second (별); the beads left are those not yet on the board
function aiFromFlat(flat, color, level) {
  const c = color === 1 ? 'black' : 'white'; const board = Array.from({ length: N }, (_, y) => flat.slice(y * N, y * N + N).map((v) => (v === 1 ? 'black' : v === 2 ? 'white' : null)));
  const count = (k) => flat.filter((v) => v === k).length;
  return aiPick({ board, left: { black: BEADS - count(1), white: BEADS - count(2) }, moves: [], status: 'playing', turn: c }, c, level);
}

module.exports = { ...metadata, create, start, reset, applyMove, publicState, moveError, turned, linesOf, legalCells, aiPick, aiFromFlat, aiMoves, OUTER, INNER, BEADS, EXTRA_TURNS, N };
